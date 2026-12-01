import type {
  PlatformDetails,
  PlatformOrganization,
  VisitStatus,
} from "@fieldvisit/contracts";
import type { Database } from "../../db.js";

const organizationFields = {
  id: true,
  name: true,
  timezone: true,
  _count: {
    select: {
      members: { where: { subject: { not: null }, disabled_at: null } },
    },
  },
} as const;
const toOrganization = ({
  _count,
  ...row
}: Omit<PlatformOrganization, "active_accounts"> & {
  _count: { members: number };
}): PlatformOrganization => ({ ...row, active_accounts: _count.members });
export async function listOrganizations(db: Database) {
  const rows = await db.organization.findMany({
    select: organizationFields,
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return rows.map(toOrganization);
}
export async function getOrganization(db: Database, id: number) {
  const row = await db.organization.findUnique({
    where: { id },
    select: organizationFields,
  });
  return row ? toOrganization(row) : undefined;
}
export async function usage(db: Database, org_id: number) {
  const where = { org_id };
  return {
    branches: await db.branch.count({ where }),
    employees: await db.employee.count({ where }),
    customers: await db.customer.count({ where }),
    visits: await db.visit.count({ where }),
  };
}
export async function visitStatuses(db: Database, org_id: number) {
  const rows = await db.visit.groupBy({
    by: ["status"],
    where: { org_id },
    _count: { _all: true },
    orderBy: { status: "asc" },
  });
  return rows.map((row) => ({ status: row.status, total: row._count._all }));
}
export const recordAccess = (db: Database, actor_id: number, org_id: number) =>
  db.platformAccess.createMany({ data: [{ actor_id, org_id }] });
export async function members(
  db: Database,
  org_id: number,
): Promise<PlatformDetails["members"]> {
  const rows = await db.member.findMany({
    where: { org_id },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      subject: true,
      disabled_at: true,
    },
  });
  return rows.map(({ subject, disabled_at, role, ...row }) => ({
    ...row,
    role: role as PlatformDetails["members"][number]["role"],
    status: disabled_at ? "Disabled" : subject ? "Active" : "Invited",
  }));
}
export async function recentVisits(
  db: Database,
  org_id: number,
  page: number,
): Promise<PlatformDetails["recent_visits"]> {
  const rows = await db.visit.findMany({
    where: { org_id },
    orderBy: [{ scheduled_at: "desc" }, { id: "desc" }],
    take: 25,
    skip: (page - 1) * 25,
    select: {
      id: true,
      scheduled_at: true,
      status: true,
      outcome: true,
      review: true,
      work_order_reference: true,
      workflow: { select: { name: true } },
      employee: { select: { name: true } },
      location: { select: { name: true, customer: { select: { name: true } } } },
    },
  });
  return rows.map(({ workflow, employee, location, scheduled_at, status, ...row }) => ({
    ...row,
    visit_type: workflow.name,
    employee: employee.name,
    location: location.name,
    customer: location.customer.name,
    scheduled_at: scheduled_at.toISOString(),
    status: status as VisitStatus,
  }));
}
