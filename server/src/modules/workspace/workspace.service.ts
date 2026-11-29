import { randomBytes } from "node:crypto";
import { config } from "../../config.js";
import { transaction } from "../../db.js";
import {
  choose,
  email,
  HttpError,
  int,
  requireWrite,
  str,
  timeZone,
  type User,
} from "../../http.js";
import { digest } from "../auth/auth.service.js";
import { deleteAccountSessions } from "../auth/auth.repository.js";
import * as directory from "../directory/directory.repository.js";
import * as visits from "../visits/visits.repository.js";
import * as workspace from "./workspace.repository.js";

export function snapshot(user: User) {
  return transaction(
    async (db) => ({
      user,
      branches: await directory.list(db, "branches", user),
      employees: await directory.list(db, "employees", user),
      customers: await directory.list(db, "customers", user),
      locations: await directory.list(db, "locations", user),
      workflows: await directory.list(db, "workflows", user),
      visits: await visits.list(db, user),
      followups: await workspace.followups(db, user),
      users: user.role === "owner" ? await workspace.team(db, user) : [],
    }),
    user.org_id,
  );
}
export function invite(
  user: User,
  body: Record<string, unknown>,
  existing?: number,
) {
  requireWrite(user, true);
  return transaction(async (db) => {
    const code = randomBytes(32).toString("hex");
    let invitation;
    if (existing !== undefined) {
      invitation = await workspace.renewInvitation(
        db,
        user,
        existing,
        digest(code),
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
        str(body.name, "Name"),
        email(body.email),
        choose(body.role, ["manager", "viewer"], "Role"),
        branch.id,
        digest(code),
      );
    }
    const link = new URL("/", config.appOrigin);
    link.searchParams.set("invite", code);
    return { id: invitation.id, invitation: link.toString() };
  }, user.org_id);
}
export function settings(user: User, body: Record<string, unknown>) {
  requireWrite(user, true);
  return transaction(async (db) => {
    await workspace.updateOrganization(
      db,
      user,
      str(body.name, "Company name"),
      timeZone(body.timezone),
    );
    return { ok: true };
  }, user.org_id);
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
  requireWrite(user);
  return transaction(async (db) => {
    const visit = await visits.find(db, user, int(body.visit_id, "Visit"));
    const action = str(body.action, "Required action", 1200);
    const due = str(body.due, "Due date", 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(due) ||
      new Date(due).toJSON()?.slice(0, 10) !== due
    )
      throw new HttpError(400, "Choose a valid due date.");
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
  requireWrite(user);
  const status = choose(
    body.status,
    ["Open", "In progress", "Completed", "Cancelled"],
    "Status",
  );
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
