import { database, transaction, type Database } from "../../db.js";
import { choose, fieldError, HttpError, str, type User } from "../../http.js";
import { hasSection, resolvePermissions } from "@fieldvisit/contracts/permissions";
import { requireSection } from "../workspace/access.js";
import * as visits from "./visits.repository.js";

const frequencies = ["daily", "weekly"] as const;
const kinds = ["visits", "performance", "exceptions"] as const;
type Frequency = typeof frequencies[number];
type ReportKind = typeof kinds[number];

function csvCell(value: unknown) {
  const raw = String(value ?? "");
  const safe = /^[\s]*[=+\-@]/.test(raw) || /^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

function csv(rows: Awaited<ReturnType<typeof visits.report>>) {
  const headers = ["Visit ID", "Customer", "Location", "Employee", "Scheduled", "Type", "Status", "Outcome", "Verification", "Review"];
  return "\uFEFF" + [headers, ...rows.map((row) => [row.id, row.customer, row.location, row.employee, row.scheduled_at, row.workflow, row.status, row.outcome, row.verification, row.review])]
    .map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function requireReports(user: User) {
  requireSection(user, "reports");
}

export function list(user: User) {
  requireReports(user);
  return transaction(async (db) => ({
    schedules: await db.reportSchedule.findMany({ where: { org_id: user.org_id }, orderBy: { created_at: "desc" }, select: { id: true, frequency: true, report_kind: true, next_run: true, active: true } }),
    exports: await db.reportExport.findMany({ where: { org_id: user.org_id }, orderBy: { created_at: "desc" }, take: 30, select: { id: true, schedule_id: true, status: true, error: true, created_at: true, completed_at: true } }),
  }), user.org_id).then((result) => ({
    schedules: result.schedules.map((row) => ({ ...row, frequency: row.frequency as Frequency, report_kind: row.report_kind as ReportKind, next_run: row.next_run.toISOString() })),
    exports: result.exports.map((row) => ({ ...row, status: row.status as "Pending" | "Completed" | "Failed", created_at: row.created_at.toISOString(), completed_at: row.completed_at?.toISOString() ?? null })),
  }));
}

export function createSchedule(user: User, body: Record<string, unknown>) {
  requireReports(user);
  const frequency = choose(body.frequency, frequencies, "Export frequency");
  const report_kind = choose(body.report_kind, kinds, "Report type");
  const nextRun = new Date(Date.now() + (frequency === "daily" ? 24 : 168) * 60 * 60 * 1000);
  return transaction(async (db) => db.reportSchedule.create({ data: { org_id: user.org_id, requested_by: user.id, frequency, report_kind, next_run: nextRun }, select: { id: true, frequency: true, report_kind: true, next_run: true, active: true } }), user.org_id)
    .then((row) => ({ ...row, frequency: row.frequency as Frequency, report_kind: row.report_kind as ReportKind, next_run: row.next_run.toISOString() }));
}

export function cancelSchedule(user: User, id: number) {
  requireReports(user);
  return transaction(async (db) => {
    const result = await db.reportSchedule.updateMany({ where: { id, org_id: user.org_id, active: true }, data: { active: false } });
    if (!result.count) throw new HttpError(404, "Scheduled export not found.");
    return { id, active: false };
  }, user.org_id);
}

export async function download(user: User, id: number) {
  requireReports(user);
  return transaction(async (db) => {
    const row = await db.reportExport.findFirst({ where: { id, org_id: user.org_id }, select: { status: true, content: true } });
    if (!row) throw new HttpError(404, "Report export not found.");
    if (row.status !== "Completed") throw new HttpError(409, "This report export is not ready yet.");
    return row.content;
  }, user.org_id);
}

async function scopeFor(db: Database, orgId: number, memberId: number): Promise<User> {
  const [member, org] = await Promise.all([
    db.member.findFirst({ where: { org_id: orgId, id: memberId }, select: { id: true, name: true, email: true, role: true, branch_id: true, employee_id: true } }),
    db.organization.findUniqueOrThrow({ where: { id: orgId }, select: { name: true, timezone: true, role_permissions: true } }),
  ]);
  if (!member) throw new HttpError(404, "Report owner not found.");
  return { id: member.id, org_id: orgId, name: member.name, email: member.email, role: member.role as User["role"], branch_id: member.branch_id, employee_id: member.employee_id, organization: org.name, timezone: org.timezone, platform_admin: false, permissions: resolvePermissions(member.role as User["role"], org.role_permissions) };
}

async function processOrganization(db: Database, orgId: number) {
  const schedules = await db.reportSchedule.findMany({ where: { org_id: orgId, active: true, next_run: { lte: new Date() } }, take: 10 });
  let completed = 0;
  for (const schedule of schedules) {
    const exportRow = await db.reportExport.create({ data: { org_id: orgId, schedule_id: schedule.id, requested_by: schedule.requested_by }, select: { id: true } });
    try {
      const scope = await scopeFor(db, orgId, schedule.requested_by);
      let rows = await visits.report(db, scope);
      if (schedule.report_kind === "exceptions") rows = rows.filter((row) => row.status === "Missed" || row.verification !== "Verified" || row.review === "Investigating" || Boolean(row.checklist_exception) || Boolean(row.outcome && row.outcome !== "Successfully completed"));
      const content = csv(rows);
      const next = new Date(schedule.next_run.getTime() + (schedule.frequency === "daily" ? 24 : 168) * 60 * 60 * 1000);
      await db.reportExport.update({ where: { id: exportRow.id, org_id: orgId }, data: { status: "Completed", content, completed_at: new Date() } });
      await db.reportSchedule.update({ where: { id: schedule.id, org_id: orgId }, data: { next_run: next } });
      completed++;
    } catch (error) {
      await db.reportExport.update({ where: { id: exportRow.id, org_id: orgId }, data: { status: "Failed", error: error instanceof Error ? error.message : "Report generation failed.", completed_at: new Date() } });
    }
  }
  return completed;
}

export async function processScheduledReports() {
  const organizations = await database().organization.findMany({ select: { id: true } });
  let completed = 0;
  for (const organization of organizations) completed += await transaction((db) => processOrganization(db, organization.id), organization.id);
  return completed;
}
