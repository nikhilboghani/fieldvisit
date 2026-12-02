import { randomBytes } from "node:crypto";
import type { VisitExecution } from "@fieldvisit/contracts";
import { configurableRoles, hasSection, resolvePermissions } from "@fieldvisit/contracts/permissions";
import { config } from "../../config.js";
import { transaction, type Database } from "../../db.js";
import {
  choose,
  calendarDate,
  email,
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

export function snapshot(user: User) {
  return transaction(async (db) => {
    const org = await db.organization.findUniqueOrThrow({
      where: { id: user.org_id },
      select: { role_permissions: true, business_profile: true, default_geofence_radius: true, default_visit_duration: true },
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
      companyProfile: hasSection(effective, "company") ? companyProfile(org.business_profile, user.role === "owner") : undefined,
      defaults: {
        default_geofence_radius: org.default_geofence_radius,
        default_visit_duration: org.default_visit_duration,
      },
      accessPolicies: user.role === "owner" ? Object.fromEntries(configurableRoles.map((role) => [role, resolvePermissions(role, org.role_permissions)])) : undefined,
    };
  }, user.org_id);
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
