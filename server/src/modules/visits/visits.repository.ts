import type { Visit, VisitRecord, VisitStatus } from "@fieldvisit/contracts";
import type { Database } from "../../db.js";
import { branchAccess, HttpError, type User } from "../../http.js";

export async function list(db: Database, user: User): Promise<Visit[]> {
  const rows = await db.visit.findMany({
    where: { org_id: user.org_id, branch_id: user.branch_id ?? undefined },
    orderBy: [{ scheduled_at: "asc" }, { id: "asc" }],
    include: {
      location: {
        select: {
          name: true,
          address: true,
          customer: { select: { id: true, name: true } },
        },
      },
      employee: { select: { name: true } },
      workflow: { select: { name: true } },
      branch: { select: { name: true } },
    },
  });
  return rows.map(({ location, employee, workflow, branch, ...visit }) => ({
    ...visit,
    scheduled_at: visit.scheduled_at.toISOString(),
    status: visit.status as VisitStatus,
    location: location.name,
    address: location.address,
    customer_id: location.customer.id,
    customer: location.customer.name,
    employee: employee.name,
    workflow: workflow.name,
    branch: branch.name,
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
  at: string;
  duration: number;
  priority: string;
  instructions: string;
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
      scheduled_at: new Date(visit.at),
      duration: visit.duration,
      priority: visit.priority,
      instructions: visit.instructions,
      previous_visit_id: visit.previousVisit,
    },
    select: { id: true },
  });
export function update(
  db: Database,
  user: User,
  id: number,
  fields: Partial<
    Pick<VisitRecord, "scheduled_at" | "status" | "employee_id" | "review">
  >,
) {
  const { scheduled_at, ...data } = fields;
  return db.visit.update({
    where: { id, org_id: user.org_id },
    data: {
      ...data,
      ...(scheduled_at ? { scheduled_at: new Date(scheduled_at) } : {}),
      version: { increment: 1 },
    },
    select: { id: true },
  });
}
