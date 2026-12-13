import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { VisitExecution } from "@fieldvisit/contracts";
import { configurableRoles, hasSection, resolvePermissions } from "@fieldvisit/contracts/permissions";
import { config } from "../../config.js";
import { transaction, type Database } from "../../db.js";
import {
  choose,
  calendarDate,
  email,
  fieldError,
  HttpError,
  int,
  requireWrite,
  str,
  validateField,
  type User,
} from "../../http.js";
import { digest } from "../auth/auth.service.js";
import { deleteAccountSessions } from "../auth/auth.repository.js";
import * as directory from "../directory/directory.repository.js";
import * as visits from "../visits/visits.repository.js";
import * as workspace from "./workspace.repository.js";
import { requireSection, visibleDirectory } from "./access.js";
import { companyProfile } from "./settings.service.js";
import { planDetails } from "./subscription.service.js";
import { loadRescheduleRequests } from "../visits/rescheduling.js";

export function snapshot(user: User) {
  return transaction(async (db) => {
    const org = await db.organization.findUniqueOrThrow({
      where: { id: user.org_id },
      select: {
        role_permissions: true, business_profile: true, default_geofence_radius: true, default_visit_duration: true,
        working_days: true, working_hours: true, early_checkin_minutes: true, late_grace_minutes: true,
        approval_policy: true, evidence_retention_days: true, notification_preferences: true,
        subscription_plan: true, subscription_status: true, trial_ends_at: true, subscription_renews_at: true, subscription_cancel_at: true, billing_grace_days: true, subscription_past_due_at: true,
      },
    });
    const effective = { ...user, permissions: resolvePermissions(user.role, org.role_permissions) };
    return {
      user: effective,
      branches: hasSection(effective, "branches") ? (await directory.list(db, "branches", user)).map((row) => visibleDirectory(effective, "branches", row)) : [],
      employees: hasSection(effective, "employees") ? (await directory.list(db, "employees", user)).map((row) => visibleDirectory(effective, "employees", row)) : [],
      customers: hasSection(effective, "customers") ? (await directory.list(db, "customers", user)).map((row) => visibleDirectory(effective, "customers", row)) : [],
      locations: hasSection(effective, "customers") ? (await directory.list(db, "locations", user)).map((row) => visibleDirectory(effective, "locations", row)) : [],
      siteAddressSearch: Boolean(config.geocodingKey) || !config.secure,
      workflows: hasSection(effective, "workflows") ? await directory.list(db, "workflows", user) : [],
      visits: hasSection(effective, "visits") ? await visits.list(db, effective) : [],
      followups: hasSection(effective, "followups") ? await workspace.followups(db, user) : [],
      users: user.role === "owner" ? await workspace.team(db, user) : [],
      dataRequests: user.role === "owner" ? await dataRequests(db, user) : [],
      preservationHolds: user.role === "owner" ? await loadPreservationHolds(db, user) : undefined,
      rescheduleRequests: user.role !== "technician" && hasSection(effective, "visits", "review") ? await loadRescheduleRequests(db, effective) : [],
      companyProfile: hasSection(effective, "company") ? companyProfile(org.business_profile, user.role === "owner") : undefined,
      defaults: {
        default_geofence_radius: org.default_geofence_radius,
        default_visit_duration: org.default_visit_duration,
        working_days: org.working_days,
        working_hours: org.working_hours,
        early_checkin_minutes: org.early_checkin_minutes,
        late_grace_minutes: org.late_grace_minutes,
        approval_policy: org.approval_policy,
        evidence_retention_days: org.evidence_retention_days,
        notification_preferences: org.notification_preferences,
      },
      subscription: {
        plan: org.subscription_plan,
        plan_label: planDetails(org.subscription_plan).label,
        status: org.subscription_status,
        trial_ends_at: org.trial_ends_at?.toISOString() ?? null,
        renews_at: org.subscription_renews_at?.toISOString() ?? null,
        cancel_at: org.subscription_cancel_at?.toISOString() ?? null,
        billing_grace_days: org.billing_grace_days,
        past_due_at: org.subscription_past_due_at?.toISOString() ?? null,
        limits: planDetails(org.subscription_plan),
      },
      accessPolicies: user.role === "owner" ? Object.fromEntries(configurableRoles.map((role) => [role, resolvePermissions(role, org.role_permissions)])) : undefined,
    };
  }, user.org_id);
}

export async function dataRequests(db: Database, user: User) {
  return (await db.dataRequest.findMany({
    where: { org_id: user.org_id },
    orderBy: { requested_at: "desc" },
    include: { requester: { select: { name: true } } },
  })).map((row) => ({
    id: row.id, kind: row.kind as "export" | "deletion", status: row.status as "Pending" | "Scheduled" | "Cancelled" | "Completed",
    reason: row.reason, requested_by: row.requester.name, requested_at: row.requested_at.toISOString(),
    resolved_at: row.resolved_at?.toISOString() ?? null, execute_after: row.execute_after?.toISOString() ?? null,
  }));
}

export function listDataRequests(user: User) {
  requireWrite(user, true);
  return transaction((db) => dataRequests(db, user), user.org_id);
}

async function loadPreservationHolds(db: Database, user: User) {
  return (await db.evidencePreservationHold.findMany({
    where: { org_id: user.org_id },
    orderBy: { placed_at: "desc" },
    include: {
      visit: { select: { id: true, scheduled_at: true, status: true, location: { select: { name: true, customer: { select: { name: true } } } } } },
      placer: { select: { name: true } },
      releaser: { select: { name: true } },
    },
  })).map((row) => ({
    id: row.id, visit_id: row.visit_id, customer: row.visit.location.customer.name, location: row.visit.location.name,
    scheduled_at: row.visit.scheduled_at.toISOString(), visit_status: row.visit.status,
    reason: row.reason, status: row.status as "Active" | "Released", placed_by: row.placer.name,
    placed_at: row.placed_at.toISOString(), released_by: row.releaser?.name ?? null, released_at: row.released_at?.toISOString() ?? null,
  }));
}

export function listPreservationHolds(user: User) {
  requireWrite(user, true);
  return transaction((db) => loadPreservationHolds(db, user), user.org_id);
}

export function createPreservationHold(user: User, body: Record<string, unknown>) {
  requireWrite(user, true);
  const visit_id = int(body.visit_id, "Visit");
  const reason = validateField("reason", () => str(body.reason, "Preservation reason", 1200, true));
  return transaction(async (db) => {
    const visit = await db.visit.findFirst({ where: { org_id: user.org_id, id: visit_id }, select: { id: true } });
    if (!visit) throw new HttpError(404, "Visit not found.");
    const existing = await db.evidencePreservationHold.findFirst({ where: { org_id: user.org_id, visit_id, status: "Active" }, select: { id: true } });
    if (existing) throw new HttpError(409, "This visit already has an active preservation hold.");
    const hold = await db.evidencePreservationHold.create({ data: { org_id: user.org_id, visit_id, placed_by: user.id, reason }, select: { id: true } });
    await db.activity.create({ data: { org_id: user.org_id, visit_id, actor: user.name, action: "Evidence preservation hold placed", details: reason } });
    return { id: hold.id, status: "Active" as const };
  }, user.org_id);
}

export function releasePreservationHold(user: User, id: number) {
  requireWrite(user, true);
  return transaction(async (db) => {
    const hold = await db.evidencePreservationHold.findFirst({ where: { org_id: user.org_id, id, status: "Active" }, select: { id: true, visit_id: true } });
    if (!hold) throw new HttpError(404, "Active preservation hold not found.");
    await db.evidencePreservationHold.update({ where: { id, org_id: user.org_id }, data: { status: "Released", released_by: user.id, released_at: new Date() } });
    await db.activity.create({ data: { org_id: user.org_id, visit_id: hold.visit_id, actor: user.name, action: "Evidence preservation hold released", details: "Automated evidence retention may apply according to workspace policy." } });
    return { id, status: "Released" as const };
  }, user.org_id);
}

export function createDataRequest(user: User, body: Record<string, unknown>) {
  requireWrite(user, true);
  const kind = validateField("kind", () => choose(body.kind, ["export", "deletion"], "Data request"));
  const reason = validateField("reason", () => str(body.reason, "Reason", 1200, false));
  if (kind === "deletion" && !reason) throw fieldError("reason", "Explain why the organization deletion request is needed.");
  return transaction(async (db) => {
    const pending = await db.dataRequest.findFirst({ where: { org_id: user.org_id, kind, status: { in: ["Pending", "Scheduled"] } }, select: { id: true } });
    if (pending) throw new HttpError(409, `A data ${kind} request is already pending.`);
    const row = await db.dataRequest.create({ data: { org_id: user.org_id, requested_by: user.id, kind, reason }, select: { id: true, kind: true, status: true } });
    return { id: row.id, kind: row.kind, status: row.status };
  }, user.org_id);
}

async function lockDataRequest(db: Database, user: User, id: number) {
  await db.$queryRaw`select id from fieldvisit.data_requests where org_id=${user.org_id} and id=${id} for update`;
}

export function cancelDataRequest(user: User, id: number) {
  requireWrite(user, true);
  return transaction(async (db) => {
    await lockDataRequest(db, user, id);
    const row = await db.dataRequest.findFirst({ where: { org_id: user.org_id, id } });
    if (!row) throw new HttpError(404, "Data request not found.");
    if (!(["Pending", "Scheduled"] as string[]).includes(row.status)) throw new HttpError(409, "Only a pending or scheduled data request can be cancelled.");
    await db.dataRequest.update({ where: { id, org_id: user.org_id }, data: { status: "Cancelled", resolved_by: user.id, resolved_at: new Date() } });
    return { ok: true };
  }, user.org_id);
}

export function scheduleDataDeletion(user: User, id: number, body: Record<string, unknown>) {
  requireWrite(user, true);
  const confirmation = validateField("confirmation", () => str(body.confirmation, "Organization name confirmation", 200, true));
  return transaction(async (db) => {
    await lockDataRequest(db, user, id);
    const organization = await db.organization.findUnique({ where: { id: user.org_id }, select: { name: true } });
    const row = await db.dataRequest.findFirst({ where: { org_id: user.org_id, id, kind: "deletion", status: "Pending" } });
    if (!row) throw new HttpError(404, "Pending deletion request not found.");
    if (confirmation !== organization?.name) throw fieldError("confirmation", "Type the organization name exactly to schedule deletion.");
    const executeAfter = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const confirmationHash = createHash("sha256").update(`${id}:${confirmation}`).digest("hex");
    await db.dataRequest.update({ where: { id, org_id: user.org_id }, data: { status: "Scheduled", execute_after: executeAfter, confirmation_hash: confirmationHash } });
    return { id, execute_after: executeAfter.toISOString() };
  }, user.org_id);
}

export function executeDataDeletion(user: User, id: number, body: Record<string, unknown>) {
  requireWrite(user, true);
  const confirmation = validateField("confirmation", () => str(body.confirmation, "Organization name confirmation", 200, true));
  return transaction(async (db) => {
    await lockDataRequest(db, user, id);
    const row = await db.dataRequest.findFirst({ where: { org_id: user.org_id, id, kind: "deletion", status: "Scheduled" } });
    if (!row || !row.execute_after || !row.confirmation_hash) throw new HttpError(404, "Scheduled deletion request not found.");
    if (row.execute_after > new Date()) throw new HttpError(409, `Deletion is scheduled after ${row.execute_after.toISOString()}.`);
    const expected = Buffer.from(row.confirmation_hash, "hex");
    const actual = createHash("sha256").update(`${id}:${confirmation}`).digest();
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw fieldError("confirmation", "The organization name confirmation is invalid.");
    const org = user.org_id;
    const [workspace] = await db.$queryRaw<{ stripe_subscription_id: string | null; subscription_status: string }[]>`
      select stripe_subscription_id, subscription_status from fieldvisit.organizations where id=${org} for update
    `;
    if (workspace?.stripe_subscription_id && workspace.subscription_status !== "cancelled")
      throw new HttpError(409, "Finish cancelling the paid subscription before deleting the workspace.");
    const [platformAccount] = await db.$queryRaw<{ id: number }[]>`
      select u.id from fieldvisit.users u join fieldvisit.platform_admins p on p.user_id=u.id where u.org_id=${org} limit 1
    `;
    if (platformAccount) throw new HttpError(409, "This workspace has a platform administrator. Contact platform support before deleting it.");
    await db.$executeRaw`delete from fieldvisit.visit_photos where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.evidence_preservation_holds where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.visit_notifications where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.notification_jobs where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.activity where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.followups where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.visit_reschedule_requests where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.visit_assignees where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.visits where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.employee_branch_access where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.locations where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.customers where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.customer_imports where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.workflows where org_id=${org}`;
    await db.$executeRaw`update fieldvisit.users set employee_id=null, branch_id=null where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.employees where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.branches where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.invitation_events where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.report_exports where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.report_schedules where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.data_requests where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.billing_events where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.sessions where user_id in (select id from fieldvisit.users where org_id=${org})`;
    await db.$executeRaw`delete from fieldvisit.users where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.platform_access_log where org_id=${org}`;
    await db.$executeRaw`delete from fieldvisit.organizations where id=${org}`;
    return { id, deleted: true };
  }, user.org_id);
}

export async function exportWorkspace(user: User) {
  requireWrite(user, true);
  return { exported_at: new Date().toISOString(), workspace: await snapshot(user) };
}
export function invite(
  user: User,
  body: Record<string, unknown>,
  existing?: number,
) {
  requireWrite(user, true);
  return transaction(async (db) => {
    if (existing === undefined && body.role === "technician")
      return inviteFieldEmployee(db, user, int(body.employee_id, "Employee"));

    const code = randomBytes(32).toString("hex");
    let invitation;
    if (existing !== undefined) {
      const member = await workspace.lockMember(db, user, existing);
      if (!member || member.subject)
        throw new HttpError(404, "Pending invitation not found.");
      const profile = member.employee_id === null
        ? undefined
        : await fieldEmployee(db, user, member.employee_id);
      invitation = await workspace.renewInvitation(
        db,
        user,
        existing,
        digest(code),
        profile,
      );
      if (!invitation)
        throw new HttpError(404, "Pending invitation not found.");
      await workspace.recordInvitationEvent(db, user.org_id, invitation.id, "Resent", user.name);
    } else {
      const branch = await directory.find(
        db,
        "branches",
        int(body.branch_id, "Branch"),
        user,
      );
      invitation = await workspace.createInvitation(
        db,
        user,
        validateField("name", () => str(body.name, "Name")),
        validateField("email", () => email(body.email)),
        validateField("role", () => choose(body.role, ["manager", "viewer"], "Role")),
        branch.id,
        digest(code),
      );
      await workspace.recordInvitationEvent(db, user.org_id, invitation.id, "Created", user.name);
    }
    return invitationResult(invitation.id, code);
  }, user.org_id);
}
export async function inviteFieldEmployee(
  db: Database,
  user: User,
  employeeId: number,
) {
  requireWrite(user, true);
  const employee = await fieldEmployee(db, user, employeeId);
  const member = await db.member.findUnique({
    where: { org_id_employee_id: { org_id: user.org_id, employee_id: employeeId } },
    select: { id: true },
  });
  if (member)
    throw new HttpError(
      409,
      "This employee already has an account or invitation in Team access.",
    );
  const code = randomBytes(32).toString("hex");
  const invitation = await workspace.createInvitation(
    db,
    user,
    employee.name,
    employee.email,
    "technician",
    employee.branch_id,
    digest(code),
    employeeId,
  );
  await workspace.recordInvitationEvent(db, user.org_id, invitation.id, "Created", user.name);
  return invitationResult(invitation.id, code);
}
function invitationResult(id: number, code: string) {
  const link = new URL("/", config.appOrigin);
  link.searchParams.set("invite", code);
  return { id, invitation: link.toString() };
}
async function fieldEmployee(db: Database, user: User, id: number) {
  const employee = await directory.find(db, "employees", id, user, true);
  if (employee.status !== "Active" || !employee.email)
    throw new HttpError(400, "Choose an active employee with an email address.");
  return {
    name: employee.name,
    email: email(employee.email),
    branch_id: employee.branch_id,
  };
}
export function changeMember(
  user: User,
  id: number,
  body: Record<string, unknown>,
) {
  requireWrite(user, true);
  const action = choose(
    body.action,
    ["edit", "disable", "enable", "cancel"],
    "Action",
  );
  return transaction(async (db) => {
    const member = await workspace.lockMember(db, user, id);
    if (!member) throw new HttpError(404, "Team member not found.");
    if (action === "edit") {
      if (member.role === "technician")
        throw new HttpError(400, "Field employee access is linked to the employee record.");
      const role = choose(body.role, ["manager", "viewer"], "Role");
      const branch = await directory.find(
        db,
        "branches",
        int(body.branch_id, "Branch"),
        user,
      );
      await workspace.setMemberRole(db, id, role, branch.id);
    } else if (action === "cancel") {
      if (member.subject)
        throw new HttpError(409, "This invitation has already been accepted.");
      await workspace.disableMember(db, id, true);
      await workspace.recordInvitationEvent(db, user.org_id, id, "Cancelled", user.name);
    } else {
      if (!member.subject)
        throw new HttpError(
          409,
          "This team member has not accepted an invitation.",
        );
      await workspace.disableMember(db, id, action === "disable");
    }
    if (action === "disable") await deleteAccountSessions(db, id);
    return { id };
  }, user.org_id);
}
export function createFollowup(user: User, body: Record<string, unknown>) {
  requireSection(user, "followups", "add");
  requireSection(user, "visits");
  return transaction(async (db) => {
    const requested = body.from_request === true;
    const visit = await visits.find(db, user, int(body.visit_id, "Visit"), requested);
    const action = validateField("action", () => str(body.action, "Required action", 1200));
    const due = validateField("due", () => calendarDate(body.due, "Due date"));
    if (requested) {
      const handoff = (visit.execution as VisitExecution).followup_request;
      if (handoff?.action !== action || handoff.due !== due)
        throw new HttpError(409, "The technician’s request changed. Reopen the visit to review the current request.");
      const existing = await db.followup.findFirst({
        where: { org_id: user.org_id, visit_id: visit.id, action, due: new Date(due), status: { not: "Cancelled" } },
        select: { id: true },
      });
      if (existing) return existing;
    }
    const result = await workspace.addFollowup(db, user, visit.id, action, due);
    await visits.audit(db, user, visit.id, "Follow-up created", action);
    return result;
  }, user.org_id);
}
export function changeFollowup(
  user: User,
  id: number,
  body: Record<string, unknown>,
) {
  requireSection(user, "followups");
  const status = choose(
    body.status,
    ["Open", "In progress", "Completed", "Cancelled"],
    "Status",
  );
  requireSection(user, "followups", status === "Cancelled" ? "cancel" : "edit");
  return transaction(async (db) => {
    const followup = await workspace.findFollowup(db, user, id);
    if (!followup) throw new HttpError(404, "Follow-up not found.");
    await visits.find(db, user, followup.visit_id);
    if (followup.status !== status) {
      if (followup.return_visit_id !== null && (status !== "Cancelled" || followup.status === "Completed"))
        throw new HttpError(409, "Follow-up progress is tracked on the linked return visit.");
      await workspace.updateFollowup(db, user, id, status);
      await visits.audit(
        db,
        user,
        followup.visit_id,
        "Follow-up " + status.toLowerCase(),
        followup.action,
      );
    }
    return { id };
  }, user.org_id);
}
