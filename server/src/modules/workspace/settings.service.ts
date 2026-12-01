import type { CompanyProfile } from "@fieldvisit/contracts";
import { configurableRoles, fields, normalizeActions, resolvePermissions, sections, type PermissionPolicy, type SectionAction } from "@fieldvisit/contracts/permissions";
import { transaction, type Database } from "../../db.js";
import { choose, email, HttpError, int, requireWrite, str, timeZone, validateField, type User } from "../../http.js";
import { phoneProblem } from "@fieldvisit/contracts/phone";

const profileFields = {
  legal_name: ["Legal business name", 150], industry: ["Industry", 120], website: ["Website", 300],
  support_email: ["Support email", 254], support_phone: ["Support phone", 40],
  address: ["Street address", 300], city: ["City", 100], region: ["State or region", 100],
  postal_code: ["Postal code", 25], country: ["Country", 100],
  registration_number: ["Registration number", 80], tax_id: ["Tax ID", 80],
} as const satisfies Record<keyof CompanyProfile, readonly [string, number]>;

export function companyProfile(stored: unknown, isOwner: boolean): CompanyProfile {
  const profile = stored as Partial<CompanyProfile> | null;
  return Object.fromEntries(Object.keys(profileFields).map((key) => {
    const value = profile?.[key as keyof CompanyProfile];
    return [key, typeof value === "string" && (isOwner || !["tax_id", "registration_number"].includes(key)) ? value : ""];
  })) as unknown as CompanyProfile;
}

export function workspaceDefaults(db: Database, id: number) {
  return db.organization.findUniqueOrThrow({
    where: { id },
    select: { default_visit_duration: true, default_geofence_radius: true },
  });
}

function profileValue(key: string, value: unknown, label: string, max: number) {
  const text = str(value, label, max, false);
  if (!text) return "";
  if (key === "support_email") return email(text);
  if (key === "support_phone") {
    const problem = phoneProblem(text);
    if (problem) throw new HttpError(400, problem);
  }
  if (key === "website") {
    const url = URL.parse(text);
    if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password)
      throw new HttpError(400, "Enter a website starting with https:// or http://.");
    return url.href;
  }
  return text;
}

async function lockOrganization(db: Database, id: number) {
  await db.$queryRaw`select id from fieldvisit.organizations where id=${id} for update`;
}

export function updateSettings(user: User, body: Record<string, unknown>) {
  requireWrite(user, true);
  const profile = Object.fromEntries(Object.entries(profileFields)
    .filter(([key]) => Object.hasOwn(body, key))
    .map(([key, [label, max]]) => [key, validateField(key, () => profileValue(key, body[key], label, max))]));
  const values = {
    ...(Object.hasOwn(body, "name") && { name: validateField("name", () => str(body.name, "Company name")) }),
    ...(Object.hasOwn(body, "timezone") && { timezone: validateField("timezone", () => timeZone(body.timezone)) }),
    ...(Object.hasOwn(body, "default_visit_duration") && {
      default_visit_duration: validateField("default_visit_duration", () => int(body.default_visit_duration, "Visit duration", 5, 1440)),
    }),
    ...(Object.hasOwn(body, "default_geofence_radius") && {
      default_geofence_radius: validateField("default_geofence_radius", () => int(body.default_geofence_radius, "Geofence radius", 5, 5000)),
    }),
  };
  return transaction(async (db) => {
    const id = user.org_id;
    let business_profile;
    if (Object.keys(profile).length) {
      await lockOrganization(db, id);
      const current = await db.organization.findUniqueOrThrow({ where: { id }, select: { business_profile: true } });
      business_profile = { ...companyProfile(current.business_profile, true), ...profile };
    }
    await db.organization.update({ where: { id }, data: { ...values, business_profile }, select: { id: true } });
    return { ok: true };
  }, user.org_id);
}

function parseObject(value: unknown, label: string): Record<string, unknown> {
  let parsed = value;
  if (typeof value === "string") {
    try { parsed = JSON.parse(value); } catch { throw new HttpError(400, label + " must be an object."); }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new HttpError(400, label + " must be an object.");
  return parsed as Record<string, unknown>;
}

export function updatePermissions(user: User, roleValue: unknown, body: Record<string, unknown>) {
  requireWrite(user, true);
  const role = choose(roleValue, configurableRoles, "Role");
  const input = parseObject(body.policy, "Permission policy");
  const previous = parseObject(body.previous, "Previous permission policy");
  const defaults = resolvePermissions(role);
  const valid = (policy: Record<string, unknown>) => {
    for (const [area, catalog] of [["sections", sections], ["fields", fields]] as const) {
      const values = parseObject(policy[area], area);
      if (Object.keys(values).length !== Object.keys(catalog).length)
        throw new HttpError(400, "Include every permission in the role policy.");
      for (const [key, definition] of Object.entries(catalog)) {
        const value = values[key];
        const allowed = (defaults[area] as Record<string, SectionAction[]>)[key];
        if (!Array.isArray(value) || normalizeActions(allowed, value).length !== value.length)
          throw new HttpError(400, "Invalid actions for " + definition.label + ". Check the role and action requirements.");
      }
    }
    return resolvePermissions(role, { [role]: policy });
  };
  const next: PermissionPolicy = valid(input);
  const expected = valid(previous);
  return transaction(async (db) => {
    const id = user.org_id;
    await lockOrganization(db, id);
    const current = await db.organization.findUniqueOrThrow({ where: { id }, select: { role_permissions: true } });
    if (JSON.stringify(resolvePermissions(role, current.role_permissions)) !== JSON.stringify(expected))
      throw new HttpError(409, "This role changed since you opened it. Refresh Settings and try again.");
    await db.$executeRaw`
      update fieldvisit.organizations set role_permissions = jsonb_set(role_permissions, array[${role}::text], ${JSON.stringify(next)}::jsonb)
      where id=${id}
    `;
    return { ok: true };
  }, user.org_id);
}
