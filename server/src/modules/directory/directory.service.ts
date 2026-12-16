import type { DirectoryRows, EntityKind } from "@fieldvisit/contracts";
import { phoneInput, phoneProblem } from "@fieldvisit/contracts/phone";
import { transaction, type Database } from "../../db.js";
import {
  choose,
  email,
  fieldError,
  HttpError,
  int,
  str,
  validateField,
  type User,
} from "../../http.js";
import { inviteFieldEmployee } from "../workspace/workspace.service.js";
import { checklistTemplate } from "../visits/visit-checklist.js";
import * as records from "./directory.repository.js";
import { assertEditableFields, directorySections, requireSection } from "../workspace/access.js";
import { workspaceDefaults } from "../workspace/settings.service.js";
import { assertCanAddBranch, assertCanAddEmployee, assertWorkspaceOperational } from "../workspace/subscription.service.js";

export async function save(
  kind: EntityKind,
  body: Record<string, unknown>,
  user: User,
  id?: number,
) {
  const action = id === undefined ? "add" : "edit";
  requireSection(user, directorySections[kind], action);
  assertEditableFields(user, kind, body, action);
  return transaction(async (db) => {
    const previous = id
      ? await records.find(db, kind, id, user, true)
      : undefined;
    if (id === undefined) await assertWorkspaceOperational(db, user.org_id);
    const name = validateField("name", () => str(body.name, "Name"));
    switch (kind) {
      case "branches": {
        if (id === undefined) await assertCanAddBranch(db, user);
        const prior = previous as DirectoryRows["branches"] | undefined;
        const branch_code = body.branch_code === undefined ? prior?.branch_code ?? null
          : directoryCode(body.branch_code, "branch_code", "Branch code");
        return records.save(
          db,
          user,
          {
            kind,
            data: {
              name,
              address: validateField("address", () => str(body.address, "Address", 500, false)),
              branch_code,
              dispatch_contact_name: validateField("dispatch_contact_name", () => str(body.dispatch_contact_name ?? prior?.dispatch_contact_name, "Dispatch contact", 150, false)),
              dispatch_phone: validateField("dispatch_phone", () => phoneNumber(body.dispatch_phone ?? prior?.dispatch_phone, prior?.dispatch_phone)),
            },
          },
          id,
        ).catch((error: unknown) => duplicateCode(error, "branch_code", "branch", branch_code));
      }
      case "employees":
      case "customers": {
        const prior = previous as DirectoryRows["customers" | "employees"] | undefined;
        const branch = await records.find(
          db,
          "branches",
          validateField("branch_id", () => int(body.branch_id, "Branch")),
          user,
        );
        const status = validateField("status", () => choose(
          body.status ?? "Active",
          ["Active", "Inactive"] as const,
          "Status",
        ));
        const self = kind === "employees" && id === undefined && body.self === true;
        if (self && (body.invite === true || status !== "Active"))
          throw fieldError("status", "Choose Active to add yourself as a field employee.");
        const needsEmail = kind === "employees" && id === undefined && body.invite === true && !self;
        const address = self ? user.email : validateField("email", () => {
          const value = str(body.email === undefined ? prior?.email : body.email, "Email", 254, needsEmail);
          return value ? email(value) : "";
        });
        if (needsEmail && status !== "Active")
          throw fieldError("status", "Choose Active to create a sign-in invitation.");
        const phone = validateField("phone", () => phoneNumber(body.phone === undefined ? prior?.phone : body.phone, prior?.phone));
        if (
          previous &&
          "branch_id" in previous &&
          previous.branch_id !== branch.id
        ) {
          if (user.role !== "owner") throw new HttpError(403, "Only the workspace owner can transfer records between branches.");
          await ensureTransferAllowed(db, kind, previous.id, user);
        }
        const common = {
          name,
          email: address,
          phone,
          branch_id: branch.id,
          status,
        };
        if (kind === "employees") {
          if (id === undefined) await assertCanAddEmployee(db, user);
          const priorCode = previous && "employee_code" in previous ? previous.employee_code : null;
          const employee_code = body.employee_code === undefined ? priorCode : directoryCode(body.employee_code, "employee_code", "Employee code");
          const reporting_manager_id = await reportingManagerId(
            db,
            user,
            body.reporting_manager_id === undefined && prior && "reporting_manager_id" in prior ? prior.reporting_manager_id : body.reporting_manager_id,
            branch.id,
          );
          const authorized_branch_ids = await employeeBranchIds(
            db,
            user,
            body.authorized_branch_ids === undefined && previous && "authorized_branch_ids" in previous
              ? previous.authorized_branch_ids
              : body.authorized_branch_ids,
            branch.id,
          );
          const employee = await records.save(db, user, {
            kind,
            data: {
              ...common,
              designation: validateField("designation", () => str(body.designation, "Designation", 120, false)),
              employee_code,
              reporting_manager_id,
              authorized_branch_ids,
            },
          }, id).catch((error: unknown) => duplicateCode(error, "employee_code", "employee", employee_code));
          await db.employeeBranchAccess.deleteMany({ where: { org_id: user.org_id, employee_id: employee.id } });
          await db.employeeBranchAccess.createMany({
            data: authorized_branch_ids.map((branch_id) => ({ org_id: user.org_id, employee_id: employee.id, branch_id })),
          });
          if (self) {
            const { count } = await db.member.updateMany({
              where: { id: user.id, org_id: user.org_id, role: "owner", employee_id: null },
              data: { employee_id: employee.id },
            });
            if (count === 0) throw new HttpError(409, "Your sign-in is already linked to an employee record.");
            return employee;
          }
          if (id !== undefined || body.invite !== true) return employee;
          const { invitation } = await inviteFieldEmployee(db, user, employee.id);
          return { ...employee, invitation };
        }
        const priorCustomer = prior as DirectoryRows["customers"] | undefined;
        const customer_code = body.customer_code === undefined ? priorCustomer?.customer_code ?? null
          : directoryCode(body.customer_code, "customer_code", "Customer code");
        const customer = await records.save(
          db,
          user,
          {
            kind,
            data: {
              ...common,
              contact: validateField("contact", () => str(body.contact === undefined ? priorCustomer?.contact : body.contact, "Contact", 150, false)),
              customer_code,
              category: validateField("category", () => str(body.category ?? priorCustomer?.category, "Category", 60, false)),
            },
          },
          id,
        ).catch((error: unknown) => duplicateCode(error, "customer_code", "customer", customer_code));
        if (body.locations === undefined) return customer;
        if (id !== undefined || !Array.isArray(body.locations))
          throw new HttpError(400, "Supply a list of locations when creating a customer.");
        const locationIds: number[] = [];
        for (const [index, site] of body.locations.entries()) {
          if (!site || typeof site !== "object" || Array.isArray(site))
            throw new HttpError(400, `Location ${index + 1} is invalid.`);
          requireSection(user, directorySections.locations, "add");
          assertEditableFields(user, "locations", site, "add");
          try {
            const siteName = validateField("name", () => str(site.name, "Location name"));
            const location = await saveLocation(db, user, site, customer.id, siteName);
            locationIds.push(location.id);
          } catch (error) {
            if (!(error instanceof HttpError)) throw error;
            const fields = Object.fromEntries(Object.entries(error.fields ?? {}).map(
              ([key, message]) => [`locations.${index}.${key}`, message],
            ));
            throw new HttpError(error.status, `Location ${index + 1}: ${error.message}`, fields);
          }
        }
        return { ...customer, locationIds };
      }
      case "locations": {
        const prior = previous as DirectoryRows["locations"] | undefined;
        const customer = await records.find(
          db,
          "customers",
          validateField("customer_id", () => int(body.customer_id, "Customer")),
          user,
        );
        if (
          prior && prior.customer_id !== customer.id
        )
          throw new HttpError(
            400,
            "A location cannot move to a different customer.",
          );
        return saveLocation(db, user, body, customer.id, name, prior, id);
      }
      case "workflows": {
        const prior = previous as DirectoryRows["workflows"] | undefined;
        return records.save(
          db,
          user,
          {
            kind,
            data: {
              name,
              description: validateField("description", () => str(body.description, "Description", 1000, false)),
              duration: body.duration == null
                ? prior?.duration ?? (await workspaceDefaults(db, user.org_id)).default_visit_duration
                : validateField("duration", () => int(body.duration, "Duration", 5, 1440)),
              ...checklistTemplate(body, prior),
              default_priority: validateField("default_priority", () => choose(body.default_priority ?? prior?.default_priority ?? "Normal", ["Low", "Normal", "High", "Urgent"], "Default priority")),
              default_instructions: validateField("default_instructions", () => str(body.default_instructions ?? prior?.default_instructions, "Default visit instructions", 4000, false)),
              requires_photo: body.requires_photo === undefined && previous && "requires_photo" in previous
                ? previous.requires_photo
                : body.requires_photo === true,
              requires_signature: body.requires_signature === undefined && previous && "requires_signature" in previous
                ? previous.requires_signature
                : body.requires_signature === true,
            },
          },
          id,
        );
      }
    }
  }, user.org_id);
}

async function saveLocation(
  db: Database, user: User, body: Record<string, unknown>, customerId: number,
  name: string, prior?: DirectoryRows["locations"], id?: number,
) {
  const latitude = validateField("latitude", () => coordinate(body.latitude === undefined ? prior?.latitude : body.latitude, 90, "Latitude"));
  const longitude = validateField("longitude", () => coordinate(body.longitude === undefined ? prior?.longitude : body.longitude, 180, "Longitude"));
  if ((latitude === null) !== (longitude === null))
    throw fieldError(latitude === null ? "latitude" : "longitude", "Enter both latitude and longitude.");
  return records.save(
    db,
    user,
    {
      kind: "locations",
      data: {
        name,
        customer_id: customerId,
        address: validateField("address", () => str(body.address, "Address", 500)),
        site_contact_name: validateField("site_contact_name", () => str(body.site_contact_name ?? prior?.site_contact_name, "Site contact name", 150, false)),
        site_contact_phone: validateField("site_contact_phone", () => phoneNumber(body.site_contact_phone ?? prior?.site_contact_phone, prior?.site_contact_phone)),
        arrival_instructions: validateField("arrival_instructions", () => str(body.arrival_instructions ?? prior?.arrival_instructions, "Arrival instructions", 1500, false)),
        operating_hours: validateField("operating_hours", () => str(body.operating_hours ?? prior?.operating_hours, "Operating hours", 300, false)),
        status: validateField("status", () => choose(body.status ?? prior?.status ?? "Active", ["Active", "Inactive"] as const, "Site status")),
        latitude,
        longitude,
        radius: body.radius == null
          ? prior?.radius ?? (await workspaceDefaults(db, user.org_id)).default_geofence_radius
          : validateField("radius", () => int(body.radius, "Geofence radius", 5, 5000)),
      },
    },
    id,
  );
}

export function employeeHistory(user: User, id: number) {
  requireSection(user, "employees");
  return transaction(async (db) => {
    const employee = await records.find(db, "employees", id, user);
    const rows = await db.visit.findMany({
      where: {
        org_id: user.org_id,
        employee_id: id,
        ...(user.branch_id === null ? {} : { branch_id: user.branch_id }),
      },
      orderBy: [{ scheduled_at: "desc" }, { id: "desc" }],
      take: 100,
      select: {
        id: true, employee_id: true, scheduled_at: true, status: true, outcome: true,
        verification: true, review: true, work_order_reference: true, checklist_exception: true,
        workflow: { select: { name: true } },
        branch: { select: { name: true } },
        location: { select: { name: true, address: true, customer: { select: { id: true, name: true, category: true } } } },
      },
    });
    const visits = rows.map((row) => ({
      id: row.id,
      employee_id: row.employee_id,
      scheduled_at: row.scheduled_at.toISOString(),
      status: row.status,
      outcome: row.outcome,
      verification: row.verification,
      review: row.review,
      work_order_reference: row.work_order_reference,
      checklist_exception: row.checklist_exception,
      workflow: row.workflow.name,
      branch: row.branch.name,
      location: row.location.name,
      address: row.location.address,
      customer_id: row.location.customer.id,
      customer: row.location.customer.name,
      customer_category: row.location.customer.category,
    }));
    const total = visits.length;
    const completed = visits.filter((row) => row.status === "Completed").length;
    const missed = visits.filter((row) => row.status === "Missed").length;
    const cancelled = visits.filter((row) => row.status === "Cancelled").length;
    const exceptions = visits.filter((row) => row.verification !== "Verified" || row.checklist_exception ||
      (row.outcome && row.outcome !== "Successfully completed") || row.review === "Investigating").length;
    return {
      employee,
      metrics: {
        total, completed, missed, cancelled,
        scheduled: visits.filter((row) => row.status === "Scheduled").length,
        in_progress: visits.filter((row) => row.status === "In progress").length,
        exceptions,
        approved: visits.filter((row) => row.review === "Approved").length,
        pending_review: visits.filter((row) => ["Pending review", "Investigating"].includes(row.review)).length,
        completion_rate: total ? Math.round((completed / total) * 100) : 0,
      },
      visits,
    };
  }, user.org_id);
}

async function reportingManagerId(db: Database, user: User, value: unknown, employeeBranch: number) {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  const id = int(value, "Reporting manager");
  const manager = await db.member.findFirst({
    where: {
      id,
      org_id: user.org_id,
      role: { in: ["owner", "manager"] },
      disabled_at: null,
      OR: [{ branch_id: null }, { branch_id: employeeBranch }],
    },
    select: { id: true },
  });
  if (!manager) throw fieldError("reporting_manager_id", "Choose an active owner or manager in this workspace and branch.");
  return manager.id;
}

async function employeeBranchIds(db: Database, user: User, value: unknown, primaryBranch: number) {
  if (value !== undefined && user.role !== "owner")
    throw new HttpError(403, "Only the workspace owner can manage an employee's authorized branches.");
  const raw = value === undefined ? [primaryBranch] : value;
  if (!Array.isArray(raw) || raw.length === 0) throw fieldError("authorized_branch_ids", "Select at least one authorized branch.");
  const ids = [...new Set(raw.map((item) => int(item, "Authorized branch")))];
  if (!ids.includes(primaryBranch)) ids.push(primaryBranch);
  const branches = await db.branch.findMany({ where: { org_id: user.org_id, id: { in: ids } }, select: { id: true } });
  if (branches.length !== ids.length) throw fieldError("authorized_branch_ids", "Choose branches from this workspace.");
  return ids;
}

export function directoryCode(value: unknown, field: string, label: string) {
  return validateField(field, () => {
    const code = str(value, label, 30, false);
    if (!code) return null;
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(code))
      throw new HttpError(400, "Start with a letter or number. Use letters, numbers, hyphens, or underscores.");
    return code.toUpperCase();
  });
}
function duplicateCode(error: unknown, field: string, entity: string, code: string | null): never {
  if (code && error && typeof error === "object" && "code" in error && (error.code === "P2002" || error.code === "23505")) {
    if (field === "branch_code" && (!(error instanceof Error) || !error.message.includes(field))) throw error;
    const message = `This ${entity} code is already in use in your workspace.`;
    throw new HttpError(409, message, { [field]: message });
  }
  throw error;
}
async function ensureTransferAllowed(
  db: Database,
  kind: "employees" | "customers",
  id: number,
  user: User,
) {
  const pending = await db.visit.findFirst({
    where: {
      org_id: user.org_id,
      status: { in: ["Scheduled", "In progress"] },
      ...(kind === "employees"
        ? { employee_id: id }
        : { location: { customer_id: id } }),
    },
    select: { id: true },
  });
  if (pending)
    throw new HttpError(
      409,
      "Resolve active visits before moving this record to another branch.",
    );
}
export function coordinate(value: unknown, limit: number, label: string) {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  const number = Number(value);
  if (
    (typeof value !== "number" && (typeof value !== "string" || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()))) ||
    !Number.isFinite(number) ||
    Math.abs(number) > limit
  )
    throw new HttpError(400, label + " is invalid.");
  return number;
}
export function phoneNumber(value: unknown, previous = "") {
  const phone = str(value, "Phone", 40, false);
  if (!phone) return "";
  if (previous && [previous, phoneInput(previous).trim()].includes(phone)) return previous;
  const problem = phoneProblem(phone);
  if (problem) throw new HttpError(400, problem);
  return phoneInput(phone).trim();
}
