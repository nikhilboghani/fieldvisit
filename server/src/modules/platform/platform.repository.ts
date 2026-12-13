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
  subscription_plan: true,
  subscription_status: true,
  trial_ends_at: true,
  subscription_renews_at: true,
  _count: {
    select: {
      members: { where: { subject: { not: null }, disabled_at: null } },
    },
  },
} as const;
type OrganizationRow = {
  id: number;
  name: string;
  timezone: string;
  subscription_plan: string;
  subscription_status: string;
  trial_ends_at: Date | null;
  subscription_renews_at: Date | null;
  _count: { members: number };
};
const toOrganization = ({ _count, ...row }: OrganizationRow): PlatformOrganization => ({
  ...row,
  subscription_plan: row.subscription_plan as PlatformOrganization["subscription_plan"],
  subscription_status: row.subscription_status as PlatformOrganization["subscription_status"],
  trial_ends_at: row.trial_ends_at instanceof Date ? row.trial_ends_at.toISOString() : row.trial_ends_at,
  subscription_renews_at: row.subscription_renews_at instanceof Date ? row.subscription_renews_at.toISOString() : row.subscription_renews_at,
  active_accounts: _count.members,
});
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
const planMrrMinor: Record<string, number> = { starter: 99_900, growth: 249_900, scale: 499_900 };
export async function metrics(db: Database, org_id: number) {
  const [organization, activeEmployees, recentVisits, dailyEmployees, failedPayments] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: org_id }, select: { subscription_plan: true, subscription_status: true } }),
    db.employee.count({ where: { org_id, status: "Active" } }),
    db.visit.findMany({ where: { org_id, scheduled_at: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } }, select: { status: true, outcome: true, review: true, employee_id: true } }),
    db.visit.findMany({ where: { org_id, scheduled_at: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }, status: { not: "Cancelled" } }, distinct: ["employee_id"], select: { employee_id: true } }),
    db.billingEvent.count({ where: { org_id, kind: "payment_failed", occurred_at: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } }),
  ]);
  const completed = recentVisits.filter((visit) => visit.status === "Completed").length;
  return {
    active_employees: activeEmployees,
    daily_active_employees: dailyEmployees.length,
    visits_last_30_days: recentVisits.length,
    completion_rate: recentVisits.length ? Math.round(completed / recentVisits.length * 100) : 0,
    missed_visits: recentVisits.filter((visit) => visit.status === "Missed").length,
    exceptions: recentVisits.filter((visit) => visit.status === "Missed" || visit.review === "Investigating" || (visit.outcome !== null && visit.outcome !== "Successfully completed")).length,
    mrr_minor: organization.subscription_status === "active" ? planMrrMinor[organization.subscription_plan] ?? 0 : 0,
    payment_failures_30_days: failedPayments,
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
