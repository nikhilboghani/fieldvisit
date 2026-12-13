import type { Assignment, DirectoryRows, EntityKind, Visit, VisitDetails, VisitExecution } from "@fieldvisit/contracts";
import { fields, hasField, hasSection, permissionLabels, type FieldAction, type FieldKey, type SectionAction, type SectionKey } from "@fieldvisit/contracts/permissions";
import { HttpError, type User } from "../../http.js";

export function requireSection(user: User, section: SectionKey, action: SectionAction = "view") {
  if (!hasSection(user, section, action))
    throw new HttpError(403, `Your role does not have ${permissionLabels[action].toLowerCase()} permission in this section.`);
}

export const directorySections = {
  branches: "branches",
  customers: "customers",
  locations: "customers",
  employees: "employees",
  workflows: "workflows",
} as const satisfies Record<EntityKind, SectionKey>;

export const directoryFields: Partial<Record<EntityKind, Record<string, FieldKey>>> = {
  customers: { contact: "customerContact", email: "customerEmail", phone: "customerPhone" },
  locations: {
    site_contact_name: "siteContact", site_contact_phone: "sitePhone",
    latitude: "siteGeofence", longitude: "siteGeofence", radius: "siteGeofence",
  },
  employees: { email: "employeeEmail", phone: "employeePhone" },
  branches: { dispatch_contact_name: "dispatchContact", dispatch_phone: "dispatchPhone" },
};

export function assertEditableFields(user: User, kind: EntityKind, body: Record<string, unknown>, action: Exclude<FieldAction, "view">) {
  for (const [name, field] of Object.entries(directoryFields[kind] ?? {})) {
    if (Object.hasOwn(body, name) && !hasField(user, field, action))
      throw new HttpError(403, `Your role cannot ${action} ${fields[field].label.toLowerCase()}.`);
  }
}

export function visibleDirectory<K extends EntityKind>(user: User, kind: K, row: DirectoryRows[K]): DirectoryRows[K] {
  const mapping: Record<string, FieldKey> = directoryFields[kind] ?? {};
  const redacted = Object.entries(mapping).filter(([, field]) => !hasField(user, field))
    .map(([key]) => [key, key === "radius" ? 0 : ["latitude", "longitude"].includes(key) ? null : ""]);
  return { ...row, ...Object.fromEntries(redacted) };
}

export function visibleSite<T extends Visit | Assignment>(user: User, row: T): T {
  return { ...row, site: {
    ...row.site,
    site_contact_name: hasField(user, "siteContact") ? row.site.site_contact_name : "",
    site_contact_phone: hasField(user, "sitePhone") ? row.site.site_contact_phone : "",
  } };
}

export function visibleAssignment(user: User, row: Assignment): Assignment {
  const execution = row.execution as VisitExecution & { otp?: { code_hash?: string } };
  const safeExecution = execution.otp ? { ...execution, otp: (({ code_hash: _hash, ...safe }) => safe)(execution.otp) } : execution;
  return { ...visibleSite(user, row), execution: safeExecution, dispatch: {
    dispatch_contact_name: hasField(user, "dispatchContact") ? row.dispatch.dispatch_contact_name : "",
    dispatch_phone: hasField(user, "dispatchPhone") ? row.dispatch.dispatch_phone : "",
  } };
}

export function visibleVisitDetails(user: User, detail: VisitDetails): VisitDetails {
  const gps = hasField(user, "visitGps");
  const photos = hasField(user, "visitPhotos");
  const signatures = hasField(user, "visitSignatures");
  const { execution } = detail;
  const executionWithOtp = execution as VisitExecution & { otp?: { code_hash?: string; [key: string]: unknown } };
  const safeExecution = executionWithOtp.otp ? { ...executionWithOtp, otp: (({ code_hash: _hash, ...safe }) => safe)(executionWithOtp.otp) } : executionWithOtp;
  const acknowledgement = (value: typeof execution.acknowledgement) =>
    !signatures && value && "name" in value ? { name: value.name } : value;
  return {
    ...detail,
    execution: {
      ...safeExecution,
      check_in: gps ? execution.check_in : undefined,
      check_out: gps ? execution.check_out : undefined,
      acknowledgement: acknowledgement(execution.acknowledgement),
      submissions: safeExecution.submissions?.map((item) => ({
        ...item,
        acknowledgement: acknowledgement(item.acknowledgement)!,
        photo_ids: photos ? item.photo_ids : undefined,
      })),
    },
    photos: detail.photos.filter((item) => item.source === "signature" ? signatures : photos),
    activity: detail.activity.filter((event) => {
      if (!signatures && event.action === "Customer signature captured") return false;
      if (!photos && ["Visit photo added", "Visit photo removed"].includes(event.action)) return false;
      return gps || !["Checked in", "Checked out"].includes(event.action);
    }),
  };
}
