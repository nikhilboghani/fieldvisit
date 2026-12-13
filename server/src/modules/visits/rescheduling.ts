import type { VisitRescheduleRequest } from "@fieldvisit/contracts";
import { transaction, type Database } from "../../db.js";
import { choose, fieldError, HttpError, isoDate, str, validateField, type User } from "../../http.js";
import { requireSection } from "../workspace/access.js";
import { cancelVisitReminders, notifyVisit, queueVisitReminders } from "./notifications.js";
import { lockAssignedVisit } from "./execution.service.js";
import * as visits from "./visits.repository.js";
import { operatingWindowWarning, workspaceOperatingWindow } from "./operating-window.js";

async function teamHasConflict(db: Database, user: User, visit: {
  id: number; employee_id: number; duration: number;
}, at: string) {
  const employees = await visits.additionalAssigneeIds(db, user.org_id, visit.id);
  for (const id of new Set([visit.employee_id, ...employees]))
    if (await visits.overlap(db, user, id, at, visit.duration, visit.id)) return true;
  return false;
}

function display(row: {
  id: number; visit_id: number; proposed_scheduled_at: Date; reason: string; status: string; requested_at: Date; review_reason: string;
  requester: { name: string }; visit: { scheduled_at: Date; branch_id: number; location: { name: string }; employee: { name: string } };
}): VisitRescheduleRequest {
  return {
    id: row.id, visit_id: row.visit_id, customer: "", location: row.visit.location.name, employee: row.visit.employee.name,
    current_scheduled_at: row.visit.scheduled_at.toISOString(), proposed_scheduled_at: row.proposed_scheduled_at.toISOString(),
    reason: row.reason, status: row.status as VisitRescheduleRequest["status"], requested_by: row.requester.name,
    requested_at: row.requested_at.toISOString(), review_reason: row.review_reason,
  };
}

export function requestReschedule(user: User, visitId: number, body: Record<string, unknown>) {
  if (user.role !== "technician" && !(user.role === "owner" && user.employee_id !== null))
    throw new HttpError(403, "Only the assigned field employee can request a reschedule.");
  const proposed = validateField("scheduled_at", () => isoDate(body.scheduled_at));
  const reason = validateField("reason", () => str(body.reason, "Reschedule reason", 1200, true));
  if (Date.parse(proposed) <= Date.now()) throw fieldError("scheduled_at", "Choose a future date and time.");
  return transaction(async (db) => {
    const visit = await lockAssignedVisit(db, user, visitId);
    if (visit.status !== "Scheduled") throw new HttpError(409, "Only a scheduled visit can be rescheduled by request.");
    if (new Date(proposed).getTime() === visit.scheduled_at.getTime()) throw fieldError("scheduled_at", "Choose a different date and time.");
    const existing = await db.visitRescheduleRequest.findFirst({ where: { org_id: user.org_id, visit_id: visitId, status: { in: ["Pending", "Suggested"] } }, select: { id: true } });
    if (existing) throw new HttpError(409, "A reschedule request is already pending for this visit.");
    const row = await db.visitRescheduleRequest.create({
      data: { org_id: user.org_id, visit_id: visitId, requested_by: user.id, proposed_scheduled_at: new Date(proposed), reason },
      select: { id: true },
    });
    await visits.audit(db, user, visitId, "Reschedule requested", `${visit.scheduled_at.toISOString()} to ${proposed}. ${reason}`);
    await notifyVisit(db, user.org_id, visitId, "managers", `A technician requested a new time for visit #${visitId}.`, undefined, "reschedule");
    return { id: row.id, status: "Pending" };
  }, user.org_id);
}

export function listRescheduleRequests(user: User) {
  requireSection(user, "visits", "review");
  return transaction((db) => loadRescheduleRequests(db, user), user.org_id);
}

export async function loadRescheduleRequests(db: Database, user: User) {
    const rows = await db.visitRescheduleRequest.findMany({
      where: { org_id: user.org_id, ...(user.branch_id !== null && { visit: { branch_id: user.branch_id } }) },
      orderBy: { requested_at: "desc" },
      include: { requester: { select: { name: true } }, visit: { select: { scheduled_at: true, branch_id: true, location: { select: { name: true, customer: { select: { name: true } } } }, employee: { select: { name: true } } } } },
    });
    return rows.map((row) => ({ ...display(row), customer: row.visit.location.customer.name }));
}

export function decideReschedule(user: User, id: number, body: Record<string, unknown>) {
  requireSection(user, "visits", "review");
  const action = choose(body.action, ["approve", "reject", "suggest"] as const, "Reschedule decision");
  const reason = validateField("reason", () => str(body.reason, "Decision reason", 1200, action === "reject"));
  const proposed = body.scheduled_at === undefined ? undefined : validateField("scheduled_at", () => isoDate(body.scheduled_at));
  if (action === "suggest" && !proposed) throw fieldError("scheduled_at", "Choose the date and time to suggest.");
  return transaction(async (db) => {
    const request = await db.visitRescheduleRequest.findFirst({
      where: { org_id: user.org_id, id, ...(user.branch_id !== null && { visit: { branch_id: user.branch_id } }) },
      select: { visit_id: true },
    });
    if (!request) throw new HttpError(404, "Reschedule request not found.");
    const visit = await visits.find(db, user, request.visit_id, true);
    const row = await db.visitRescheduleRequest.findUniqueOrThrow({ where: { id, org_id: user.org_id } });
    if (row.status !== "Pending") throw new HttpError(409, "This reschedule request has already been decided.");
    if (visit.status !== "Scheduled") throw new HttpError(409, "Only a scheduled visit can be rescheduled.");
    const next = proposed ?? row.proposed_scheduled_at.toISOString();
    let warning: string | undefined;
    if (action === "approve" || action === "suggest") {
      if (Date.parse(next) <= Date.now()) throw fieldError("scheduled_at", "Choose a future date and time.");
      if (await teamHasConflict(db, user, visit, next))
        throw fieldError("scheduled_at", "An assigned employee already has an overlapping visit at that time.");
      warning = operatingWindowWarning(await workspaceOperatingWindow(db, user.org_id), next, visit.duration);
    }
    if (action === "approve") {
      await cancelVisitReminders(db, user.org_id, visit.id);
      await db.visit.update({ where: { id: visit.id, org_id: user.org_id }, data: { scheduled_at: new Date(next), version: { increment: 1 } } });
      await queueVisitReminders(db, user.org_id, visit.id);
    }
    await db.visitRescheduleRequest.update({ where: { id: row.id, org_id: user.org_id }, data: {
      status: action === "approve" ? "Approved" : action === "suggest" ? "Suggested" : "Rejected", reviewed_by: action === "suggest" ? null : user.id, reviewed_at: action === "suggest" ? null : new Date(), review_reason: reason,
      ...(action === "suggest" && { proposed_scheduled_at: new Date(next) }),
    } });
    await visits.audit(db, user, visit.id, action === "approve" ? "Reschedule approved" : action === "suggest" ? "Reschedule suggested" : "Reschedule rejected",
      action === "reject" ? reason : [`${visit.scheduled_at.toISOString()} to ${next}.`, reason, warning].filter(Boolean).join(" "));
    await notifyVisit(db, user.org_id, visit.id, "employee", action === "approve"
      ? `Your reschedule request for visit #${visit.id} was approved.`
      : action === "suggest" ? `Your manager suggested a new time for visit #${visit.id}. Please accept or reject it.`
      : `Your reschedule request for visit #${visit.id} was rejected. ${reason}`, undefined, "reschedule");
    return { id: row.id, status: action === "approve" ? "Approved" : action === "suggest" ? "Suggested" : "Rejected", warnings: warning ? [warning] : [] };
  }, user.org_id);
}

export function respondToSuggestion(user: User, visitId: number, requestId: number, body: Record<string, unknown>) {
  if (user.role !== "technician" && !(user.role === "owner" && user.employee_id !== null))
    throw new HttpError(403, "Only the assigned field employee can respond to a reschedule suggestion.");
  const action = choose(body.action, ["accept", "reject"] as const, "Reschedule suggestion response");
  const reason = validateField("reason", () => str(body.reason, "Response reason", 1200, action === "reject"));
  return transaction(async (db) => {
    const visit = await lockAssignedVisit(db, user, visitId);
    if (visit.status !== "Scheduled") throw new HttpError(409, "Only a scheduled visit can accept a reschedule suggestion.");
    const row = await db.visitRescheduleRequest.findFirst({ where: { org_id: user.org_id, id: requestId, visit_id: visitId, status: "Suggested" } });
    if (!row) throw new HttpError(404, "Reschedule suggestion not found.");
    const next = row.proposed_scheduled_at.toISOString();
    if (action === "accept") {
      if (Date.parse(next) <= Date.now()) throw fieldError("scheduled_at", "This suggested time has passed. Ask your manager for a new suggestion.");
      if (await teamHasConflict(db, user, visit, next))
        throw fieldError("scheduled_at", "An assigned employee already has an overlapping visit at that time.");
      await cancelVisitReminders(db, user.org_id, visit.id);
      await db.visit.update({ where: { id: visit.id, org_id: user.org_id }, data: { scheduled_at: new Date(next), version: { increment: 1 } } });
      await queueVisitReminders(db, user.org_id, visit.id);
    }
    await db.visitRescheduleRequest.update({ where: { id: row.id, org_id: user.org_id }, data: { status: action === "accept" ? "Approved" : "Rejected", reviewed_by: user.id, reviewed_at: new Date(), review_reason: reason } });
    await visits.audit(db, user, visit.id, action === "accept" ? "Reschedule suggestion accepted" : "Reschedule suggestion rejected", action === "accept" ? `${visit.scheduled_at.toISOString()} to ${next}. ${reason}` : reason);
    await notifyVisit(db, user.org_id, visit.id, "managers", action === "accept" ? `The employee accepted the suggested time for visit #${visit.id}.` : `The employee rejected the suggested time for visit #${visit.id}. ${reason}`, undefined, "reschedule");
    return { id: row.id, status: action === "accept" ? "Approved" : "Rejected" };
  }, user.org_id);
}
