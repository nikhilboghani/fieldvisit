import { Router } from "express";
import type { InboxPage } from "@fieldvisit/contracts";
import { database, transaction, type Database } from "../../db.js";
import { currentUser, int } from "../../http.js";
import { requireSection } from "../workspace/access.js";

export type NotificationCategory = "assignment" | "review" | "reschedule" | "reminder" | "followup";

export async function notifyVisit(
  db: Database,
  orgId: number,
  visitId: number,
  audience: "employee" | "managers",
  message: string,
  previousEmployee?: number,
  category: NotificationCategory = "assignment",
) {
  await db.$executeRaw`
    insert into fieldvisit.visit_notifications(org_id,visit_id,recipient_id,message)
    select v.org_id,v.id,u.id,${message}
    from fieldvisit.visits v join fieldvisit.users u on u.org_id=v.org_id
      join fieldvisit.organizations o on o.id=v.org_id
    where v.org_id=${orgId} and v.id=${visitId} and u.disabled_at is null and u.subject is not null
      and case when ${audience}='employee' then
        u.employee_id=coalesce(${previousEmployee ?? null}::integer,v.employee_id) and u.role in ('owner','technician')
      else u.role='owner' or (u.role='manager' and u.branch_id=v.branch_id) end
      and (case when ${audience}='employee' then
        (u.employee_id=coalesce(${previousEmployee ?? null}::integer,v.employee_id) or exists (
          select 1 from fieldvisit.visit_assignees va where va.org_id=v.org_id and va.visit_id=v.id and va.employee_id=u.employee_id
        )) else true end)
      and coalesce((o.notification_preferences ->> ${category})::boolean, true)
  `;
}

export async function queueVisitReminders(db: Database, orgId: number, visitId: number) {
  const organization = await db.organization.findUnique({ where: { id: orgId }, select: { notification_preferences: true } });
  const preferences = organization?.notification_preferences as { reminder?: unknown } | null | undefined;
  if (preferences?.reminder === false) return;
  const visit = await db.visit.findUnique({
    where: { id: visitId, org_id: orgId },
    select: { scheduled_at: true, duration: true, branch_id: true, employee_id: true },
  });
  if (!visit) return;
  const additional = await db.visitAssignee.findMany({ where: { org_id: orgId, visit_id: visitId }, select: { employee_id: true } });
  const employeeIds = [visit.employee_id, ...additional.map((row) => row.employee_id)];
  const recipients = await db.member.findMany({
    where: {
      org_id: orgId, subject: { not: null }, disabled_at: null,
      OR: [
        { employee_id: { in: employeeIds } },
        { role: "owner" },
        { role: "manager", branch_id: visit.branch_id },
      ],
    },
    select: { id: true },
  });
  if (!recipients.length) return;
  await db.notificationJob.createMany({
    data: recipients.flatMap(({ id }) => [
      { org_id: orgId, visit_id: visitId, recipient_id: id, kind: "Assignment reminder", scheduled_for: new Date(visit.scheduled_at.getTime() - 60 * 60_000) },
      { org_id: orgId, visit_id: visitId, recipient_id: id, kind: "Overdue reminder", scheduled_for: new Date(visit.scheduled_at.getTime() + visit.duration * 60_000) },
    ]),
    skipDuplicates: true,
  });
}

export async function cancelVisitReminders(db: Database, orgId: number, visitId: number) {
  await db.notificationJob.updateMany({
    where: { org_id: orgId, visit_id: visitId, status: "Pending" },
    data: { status: "Cancelled" },
  });
}

async function processOrganizationJobs(db: Database, orgId: number) {
  await db.$executeRaw`
    update fieldvisit.notification_jobs j
    set status='Cancelled'
    from fieldvisit.visits v
    where j.org_id=${orgId} and j.visit_id=v.id and v.org_id=j.org_id
      and j.status='Pending' and j.scheduled_for <= now() and v.status <> 'Scheduled'
  `;
  const jobs = await db.$queryRaw<{ id: number; visit_id: number; recipient_id: number; kind: string }[]>`
    select j.id,j.visit_id,j.recipient_id,j.kind
    from fieldvisit.notification_jobs j
    join fieldvisit.visits v on v.org_id=j.org_id and v.id=j.visit_id
    join fieldvisit.organizations o on o.id=v.org_id
    where j.org_id=${orgId} and j.status='Pending' and j.scheduled_for <= now()
      and v.status='Scheduled'
      and coalesce((o.notification_preferences ->> 'reminder')::boolean, true)
      and (j.kind <> 'Overdue reminder'
        or v.scheduled_at + (v.duration + o.late_grace_minutes) * interval '1 minute' <= now())
    order by j.scheduled_for,j.id
    limit 100
    for update of j skip locked
  `;
  let delivered = 0;
  for (const job of jobs) {
    const message = job.kind === "Assignment reminder"
      ? "A scheduled visit starts within one hour."
      : "A visit is overdue and has no recorded check-in. The assignment is still open.";
    try {
      await db.$executeRaw`
        insert into fieldvisit.visit_notifications(org_id,visit_id,recipient_id,message)
        values (${orgId},${job.visit_id},${job.recipient_id},${message})
      `;
      await db.notificationJob.update({ where: { id: job.id }, data: { status: "Delivered", delivered_at: new Date(), attempts: { increment: 1 } } });
      delivered++;
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 500) : "Notification delivery failed.";
      await db.notificationJob.update({
        where: { id: job.id },
        data: {
          attempts: { increment: 1 },
          last_error: detail,
          ...(job.kind === "Assignment reminder" && { scheduled_for: new Date(Date.now() + 5 * 60_000) }),
          ...(job.kind !== "Assignment reminder" && { status: "Failed" }),
        },
      });
    }
  }
  return delivered;
}

export async function processNotificationJobs() {
  const organizations = await database().organization.findMany({ select: { id: true } });
  let delivered = 0;
  for (const { id } of organizations)
    delivered += await transaction((db) => processOrganizationJobs(db, id), id);
  return delivered;
}

export const notificationRoutes = Router();

notificationRoutes.get("/notifications", async (req, res) => {
  const user = currentUser(req);
  requireSection(user, "notifications");
  const requested = int(req.query.page ?? 1, "Page", 1, 100_000);
  const pageSize = 25;
  const result = await transaction(async (db): Promise<InboxPage> => {
    const [counts] = await db.$queryRaw<{ total: number; unread: number }[]>`
      select count(*)::int as total,count(*) filter (where read_at is null)::int as unread
      from fieldvisit.visit_notifications where org_id=${user.org_id} and recipient_id=${user.id}
    `;
    const page = Math.min(requested, Math.max(1, Math.ceil(counts.total / pageSize)));
    const rows = await db.$queryRaw<{ id: number; visit_id: number; message: string; created_at: Date; read_at: Date | null }[]>`
      select id,visit_id,message,created_at,read_at from fieldvisit.visit_notifications
      where org_id=${user.org_id} and recipient_id=${user.id}
      order by id desc limit ${pageSize} offset ${(page - 1) * pageSize}
    `;
    return {
      ...counts, page, pageSize,
      items: rows.map((row) => ({ ...row, created_at: row.created_at.toISOString(), read_at: row.read_at?.toISOString() ?? null })),
    };
  }, user.org_id);
  res.json(result);
});

notificationRoutes.patch("/notifications/read", async (req, res) => {
  const user = currentUser(req);
  requireSection(user, "notifications", "markRead");
  const through = int(req.body.through, "Notification");
  await transaction((db) => db.$executeRaw`
    update fieldvisit.visit_notifications set read_at=now()
    where org_id=${user.org_id} and recipient_id=${user.id} and id<=${through} and read_at is null
  `, user.org_id);
  res.json({ ok: true });
});
