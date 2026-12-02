import type {
  Assignment as FieldAssignment,
  ChecklistItem,
  Visit,
  VisitRecord,
  VisitStatus,
  VisitExecution,
  VisitPhoto,
  VisitReportRow,
} from "@fieldvisit/contracts";
import type { Database } from "../../db.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { branchAccess, HttpError, type User } from "../../http.js";
import { visitFilters, visitPage, type VisitQuery } from "./visit-list.js";
import { visibleAssignment, visibleSite } from "../workspace/access.js";
import { hasSection } from "@fieldvisit/contracts/permissions";

export const photoMetadata = { id: true, source: true, created_at: true } as const;
export const toPhoto = (row: { id: number; source: string; created_at: Date }): VisitPhoto => ({
  ...row, created_at: row.created_at.toISOString(), source: row.source as VisitPhoto["source"],
});
const locationFields = {
  name: true,
  address: true,
  site_contact_name: true,
  site_contact_phone: true,
  arrival_instructions: true,
  operating_hours: true,
} as const;

export async function assignedToAccount(
  db: Database,
  user: User,
  query?: VisitQuery,
) {
  const activeAccount = { id: user.id, role: user.role, disabled_at: null };
  const employee = await db.employee.findFirst({
    where: {
      org_id: user.org_id,
      status: "Active",
      account: activeAccount,
    },
    select: { id: true },
  });
  if (!employee)
    throw new HttpError(403, "Your field employee access is inactive.");
  const where = {
      ...(query && await visitFilters(db, query, user)),
      org_id: user.org_id,
      employee_id: employee.id,
      employee: { status: "Active", account: activeAccount },
  };
  const load = async (page?: { skip: number; take: number }): Promise<FieldAssignment[]> => {
  const rows = await db.visit.findMany({
    where,
    ...page,
    orderBy: [{ scheduled_at: "asc" }, { id: "asc" }],
    select: {
      id: true,
      scheduled_at: true,
      duration: true,
      priority: true,
      status: true,
      instructions: true,
      work_order_reference: true,
      checklist: true,
      checklist_items: true,
      requires_photo: true,
      requires_signature: true,
      photos: { select: photoMetadata, orderBy: { id: "asc" } },
      version: true,
      outcome: true,
      verification: true,
      review: true,
      execution: true,
      location: {
        select: {
          ...locationFields,
          latitude: true,
          longitude: true,
          customer: { select: { name: true } },
        },
      },
      workflow: { select: { name: true } },
      branch: { select: { dispatch_contact_name: true, dispatch_phone: true } },
    },
  });
  return rows.map(({ location: { name, address, customer, latitude, longitude, ...site }, branch: dispatch, workflow, scheduled_at, status, execution, photos, checklist_items, ...visit }) => visibleAssignment(user, {
    ...visit,
    scheduled_at: scheduled_at.toISOString(),
    status: status as VisitStatus,
    execution: execution as VisitExecution,
    site_pin_needed: latitude === null || longitude === null,
    photos: photos.map(toPhoto),
    location: name,
    address,
    customer: customer.name,
    site,
    dispatch,
    checklist_items: checklist_items as unknown as ChecklistItem[],
    workflow: workflow.name,
  }));
  };
  return query ? visitPage(db, where, query, load) : load();
}

export async function list(db: Database, user: User): Promise<Visit[]> {
  return loadVisits(db, user, workspaceScope(user));
}
function workspaceScope(user: User): Prisma.VisitWhereInput {
  return { org_id: user.org_id, branch_id: user.branch_id ?? undefined };
}
export async function listPage(db: Database, user: User, query: VisitQuery) {
  const where = { ...await visitFilters(db, query, user), ...workspaceScope(user) };
  return visitPage(db, where, query, (page) => loadVisits(db, user, where, page));
}
async function loadVisits(db: Database, user: User, where: Prisma.VisitWhereInput, page?: { skip: number; take: number }): Promise<Visit[]> {
  const rows = await db.visit.findMany({
    where,
    ...page,
    orderBy: [{ scheduled_at: "asc" }, { id: "asc" }],
    omit: { execution: true },
    include: {
      location: {
        select: {
          ...locationFields,
          customer: { select: { id: true, name: true } },
        },
      },
      employee: { select: { name: true } },
      workflow: { select: { name: true } },
      branch: { select: { name: true } },
    },
  });
  return rows.map(({ location: { name, address, customer, ...site }, employee, workflow, branch, checklist_items, ...visit }) => visibleSite(user, {
    ...visit,
    scheduled_at: visit.scheduled_at.toISOString(),
    status: visit.status as VisitStatus,
    location: name,
    address,
    customer_id: customer.id,
    customer: customer.name,
    site,
    checklist_items: checklist_items as unknown as ChecklistItem[],
    employee: employee.name,
    workflow: workflow.name,
    branch: branch.name,
  }));
}
export async function report(db: Database, user: User): Promise<VisitReportRow[]> {
  const rows = await db.visit.findMany({
    where: workspaceScope(user),
    orderBy: [{ scheduled_at: "asc" }, { id: "asc" }],
    select: {
      id: true, employee_id: true, scheduled_at: true, status: true, outcome: true,
      verification: true, review: true, work_order_reference: true, checklist_exception: true,
      employee: { select: { name: true } },
      workflow: { select: { name: true } },
      location: { select: {
        name: true, address: true,
        customer: { select: { id: true, name: true, category: hasSection(user, "customers") } },
      } },
    },
  });
  return rows.map(({ scheduled_at, status, employee, workflow, location, ...row }) => ({
    ...row, scheduled_at: scheduled_at.toISOString(), status: status as VisitStatus,
    employee: employee.name, workflow: workflow.name, address: location.address, location: location.name,
    customer_id: location.customer.id, customer: location.customer.name, customer_category: location.customer.category ?? "",
  }));
}
export async function find(db: Database, user: User, id: number, lock = false) {
  if (lock)
    await db.$queryRaw`
    select id from fieldvisit.visits where org_id=${user.org_id} and id=${id}
      and (${user.branch_id}::int is null or branch_id=${user.branch_id}) for update
  `;
  const visit = await db.visit.findUnique({
    where: { id, org_id: user.org_id },
  });
  if (!visit) throw new HttpError(404, "Visit not found.");
  branchAccess(user, visit.branch_id);
  return visit;
}
export const history = (db: Database, user: User, visit_id: number) =>
  db.activity.findMany({
    where: { org_id: user.org_id, visit_id },
    orderBy: { id: "desc" },
    select: { id: true, actor: true, action: true, details: true, at: true },
  });
export const audit = (
  db: Database,
  user: User,
  visit_id: number,
  action: string,
  details = "",
) =>
  db.activity.create({
    data: { org_id: user.org_id, visit_id, actor: user.name, action, details },
    select: { id: true },
  });

export async function overlap(
  db: Database,
  user: User,
  employee: number,
  at: string,
  duration: number,
  exclude: number,
) {
  const [row] = await db.$queryRaw<{ id: number }[]>`
    select id from fieldvisit.visits where org_id=${user.org_id} and employee_id=${employee} and id<>${exclude}
    and status in ('Scheduled','In progress') and scheduled_at < ${at}::timestamptz + ${duration}::int * interval '1 minute'
    and scheduled_at + duration * interval '1 minute' > ${at}::timestamptz limit 1
  `;
  return row;
}
export async function recurringTime(
  db: Database,
  first: string,
  timezone: string,
  days: number,
) {
  const [row] = await db.$queryRaw<{ at: Date }[]>`
    select ((${first}::timestamptz at time zone ${timezone}) + ${days}::int * interval '1 day') at time zone ${timezone} as at
  `;
  return row.at.toISOString();
}
export const findReplacement = (
  db: Database,
  user: User,
  previous_visit_id: number,
) =>
  db.visit.findFirst({
    where: { org_id: user.org_id, previous_visit_id },
    select: { id: true },
  });

interface Assignment {
  branch: number;
  location: number;
  employee: number;
  workflow: number;
  checklist: string;
  checklistItems: Prisma.InputJsonValue;
  requiresPhoto: boolean;
  requiresSignature: boolean;
  at: string;
  duration: number;
  priority: string;
  instructions: string;
  workOrderReference: string;
  previousVisit?: number;
}
export const insert = (db: Database, user: User, visit: Assignment) =>
  db.visit.create({
    data: {
      org_id: user.org_id,
      branch_id: visit.branch,
      location_id: visit.location,
      employee_id: visit.employee,
      workflow_id: visit.workflow,
      checklist: visit.checklist,
      checklist_items: visit.checklistItems,
      requires_photo: visit.requiresPhoto,
      requires_signature: visit.requiresSignature,
      scheduled_at: new Date(visit.at),
      duration: visit.duration,
      priority: visit.priority,
      instructions: visit.instructions,
      work_order_reference: visit.workOrderReference,
      previous_visit_id: visit.previousVisit,
    },
    select: { id: true },
  });
export function update(
  db: Database,
  user: User,
  id: number,
  fields: Partial<
    Pick<VisitRecord, "scheduled_at" | "status" | "employee_id" | "review" | "outcome" | "verification" | "work_order_reference" | "checklist_exception">
  > & { execution?: VisitExecution },
) {
  const { scheduled_at, execution, ...data } = fields;
  return db.visit.update({
    where: { id, org_id: user.org_id },
    data: {
      ...data,
      ...(execution && { execution: execution as unknown as Prisma.InputJsonObject }),
      ...(scheduled_at ? { scheduled_at: new Date(scheduled_at) } : {}),
      version: { increment: 1 },
    },
    select: { id: true },
  });
}
