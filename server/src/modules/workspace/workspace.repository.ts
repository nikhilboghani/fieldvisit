import type { Followup, TeamAccount } from "@fieldvisit/contracts";
import type { Database } from "../../db.js";
import type { User } from "../../http.js";

export async function team(db: Database, user: User): Promise<TeamAccount[]> {
  const members = await db.member.findMany({
    where: { org_id: user.org_id },
    orderBy: { id: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      branch_id: true,
      employee_id: true,
      employee: { select: { branch_id: true } },
      invitation_events: { orderBy: { at: "desc" }, take: 1, select: { action: true, at: true, status: true } },
      subject: true,
      disabled_at: true,
      invitation_expires: true,
    },
  });
  const now = Date.now();
  return members.map(
    ({ subject, disabled_at, invitation_expires, role, employee, invitation_events, ...member }) => ({
      ...member,
      branch_id: employee?.branch_id ?? member.branch_id,
      role: role as User["role"],
      pending: subject === null,
      status: subject
        ? disabled_at
          ? "Disabled"
          : "Active"
        : disabled_at
          ? "Cancelled"
          : invitation_expires && invitation_expires.getTime() <= now
            ? "Expired"
            : "Invited",
      invitation_last_action: (invitation_events[0]?.action as TeamAccount["invitation_last_action"]) ?? null,
      invitation_last_status: (invitation_events[0]?.status as TeamAccount["invitation_last_status"]) ?? null,
      invitation_last_at: invitation_events[0]?.at.toISOString() ?? null,
    }),
  );
}

export const recordInvitationEvent = (
  db: Database,
  org_id: number,
  member_id: number,
  action: "Created" | "Resent" | "Cancelled" | "Accepted",
  actor: string,
  details = "",
) => db.invitationEvent.create({
  data: {
    org_id, member_id, action, actor, details,
    status: action === "Cancelled" ? "Cancelled" : action === "Accepted" ? "Accepted" : "Generated",
  },
  select: { id: true },
});
export async function followups(db: Database, user: User): Promise<Followup[]> {
  const rows = await db.followup.findMany({
    where: {
      org_id: user.org_id,
      visit:
        user.branch_id === null ? undefined : { branch_id: user.branch_id },
    },
    orderBy: [{ due: "asc" }, { id: "asc" }],
    include: {
      returnVisit: { select: { status: true, employee: { select: { name: true } } } },
      visit: {
        select: {
          location: {
            select: { name: true, customer: { select: { name: true } } },
          },
        },
      },
    },
  });
  return rows.map(({ visit, returnVisit, due, ...row }) => ({
    ...row,
    due: due.toISOString().slice(0, 10),
    location: visit.location.name,
    customer: visit.location.customer.name,
    ...(returnVisit && { return_visit_status: returnVisit.status as Followup["return_visit_status"],
      return_visit_employee: returnVisit.employee.name }),
  }));
}
const invitationFields = (hash: string) => ({
  invitation_hash: hash,
  invitation_expires: new Date(Date.now() + 7 * 86400_000),
  disabled_at: null,
});
export const createInvitation = (
  db: Database,
  user: User,
  name: string,
  email: string,
  role: string,
  branch_id: number,
  hash: string,
  employee_id?: number,
) =>
  db.member.create({
    data: {
      org_id: user.org_id,
      name,
      email,
      role,
      branch_id,
      employee_id,
      ...invitationFields(hash),
    },
    select: { id: true },
  });
export async function renewInvitation(
  db: Database,
  user: User,
  id: number,
  hash: string,
  profile?: { name: string; email: string; branch_id: number },
) {
  const [row] = await db.member.updateManyAndReturn({
    where: { id, org_id: user.org_id, subject: null },
    data: { ...invitationFields(hash), ...profile },
    select: { id: true },
  });
  return row;
}
export async function lockMember(db: Database, user: User, id: number) {
  const [row] = await db.$queryRaw<
    { subject: string | null; role: User["role"]; employee_id: number | null }[]
  >`
    select subject,role,employee_id from fieldvisit.users where org_id=${user.org_id} and id=${id} and role<>'owner' for update
  `;
  return row;
}
export const disableMember = (db: Database, id: number, disabled: boolean) =>
  db.member.update({
    where: { id },
    data: {
      disabled_at: disabled ? new Date() : null,
      invitation_hash: null,
      invitation_expires: null,
    },
    select: { id: true },
  });
export const setMemberRole = (
  db: Database,
  id: number,
  role: string,
  branch_id: number,
) =>
  db.member.update({
    where: { id },
    data: { role, branch_id },
    select: { id: true },
  });
export const addFollowup = (
  db: Database,
  user: User,
  visit_id: number,
  action: string,
  due: string,
) =>
  db.followup.create({
    data: { org_id: user.org_id, visit_id, action, due: new Date(due) },
    select: { id: true },
  });
export async function findFollowup(db: Database, user: User, id: number) {
  const [row] = await db.$queryRaw<
    { visit_id: number; return_visit_id: number | null; action: string; status: string }[]
  >`
    select visit_id,return_visit_id,action,status from fieldvisit.followups where org_id=${user.org_id} and id=${id} for update
  `;
  return row;
}
export const updateFollowup = (
  db: Database,
  user: User,
  id: number,
  status: string,
) =>
  db.followup.update({
    where: { id, org_id: user.org_id },
    data: { status },
    select: { id: true },
  });
