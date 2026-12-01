import { Router } from "express";
import type { InboxPage } from "@fieldvisit/contracts";
import { transaction, type Database } from "../../db.js";
import { currentUser, int } from "../../http.js";
import { requireSection } from "../workspace/access.js";

export async function notifyVisit(
  db: Database,
  orgId: number,
  visitId: number,
  audience: "employee" | "managers",
  message: string,
  previousEmployee?: number,
) {
  await db.$executeRaw`
    insert into fieldvisit.visit_notifications(org_id,visit_id,recipient_id,message)
    select v.org_id,v.id,u.id,${message}
    from fieldvisit.visits v join fieldvisit.users u on u.org_id=v.org_id
    where v.org_id=${orgId} and v.id=${visitId} and u.disabled_at is null and u.subject is not null
      and case when ${audience}='employee' then
        u.employee_id=coalesce(${previousEmployee ?? null}::integer,v.employee_id) and u.role in ('owner','technician')
      else u.role='owner' or (u.role='manager' and u.branch_id=v.branch_id) end
  `;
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
