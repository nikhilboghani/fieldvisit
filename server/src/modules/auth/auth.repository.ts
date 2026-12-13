import { setTenant, type Database } from "../../db.js";
import type { User } from "../../http.js";
import { resolvePermissions } from "@fieldvisit/contracts/permissions";

export async function findSession(
  db: Database,
  token: string,
): Promise<User | undefined> {
  const session = await db.session.findFirst({
    where: {
      token,
      expires: { gt: new Date() },
      member: { disabled_at: null },
    },
    select: {
      member: {
        select: {
          id: true,
          org_id: true,
          name: true,
          email: true,
          role: true,
          branch_id: true,
          employee_id: true,
          organization: { select: { name: true, timezone: true, role_permissions: true } },
          platformAdmin: { select: { user_id: true } },
        },
      },
    },
  });
  if (!session) return undefined;
  const { organization, platformAdmin, role, ...member } = session.member;
  return {
    ...member,
    role: role as User["role"],
    organization: organization.name,
    timezone: organization.timezone,
    permissions: resolvePermissions(role as User["role"], organization.role_permissions),
    platform_admin: Boolean(platformAdmin),
  };
}
export const deleteSession = (db: Database, token: string) =>
  db.session.deleteMany({ where: { token } });
export const deleteAccountSessions = (db: Database, user_id: number) =>
  db.session.deleteMany({ where: { user_id } });
export const deleteExpiredSessions = (db: Database) =>
  db.session.deleteMany({ where: { expires: { lte: new Date() } } });
export const renameAccount = (db: Database, id: number, name: string) =>
  db.member.update({ where: { id }, data: { name } });
export const saveSession = (
  db: Database,
  token: string,
  user_id: number,
  expires: Date,
) =>
  db.session.create({
    data: { token, user_id, expires },
    select: { token: true },
  });

export async function findAccount(
  db: Database,
  subject: string,
  address: string,
) {
  const rows = await db.$queryRaw<{ id: number }[]>`
    select id from fieldvisit.users where subject=${subject}::uuid or email=${address}
    order by id for update
  `;
  return db.member.findMany({
    where: { id: { in: rows.map((row) => row.id) } },
  });
}
export async function createWorkspace(
  db: Database,
  name: string,
  email: string,
  subject: string,
  organization: string,
) {
  const org = await db.organization.create({
    data: { name: organization, trial_ends_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000) },
    select: { id: true },
  });
  await setTenant(db, org.id);
  await db.branch.create({
    data: { org_id: org.id, name: "Main branch" },
    select: { id: true },
  });
  return db.member.create({
    data: { org_id: org.id, name, email, subject, role: "owner" },
    select: { id: true },
  });
}
export const claimAccount = (db: Database, id: number, subject: string) =>
  db.member.update({
    where: { id },
    data: { subject, invitation_hash: null, invitation_expires: null },
  });

export const recordInvitationAccepted = (db: Database, org_id: number, member_id: number, actor: string) =>
  db.invitationEvent.create({
    data: { org_id, member_id, action: "Accepted", status: "Accepted", actor },
    select: { id: true },
  });
