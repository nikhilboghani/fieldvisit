import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { requireAuthConfig } from "../../config.js";
import { database, setTenant, transaction } from "../../db.js";
import { email, HttpError, str, type User } from "../../http.js";
import * as accounts from "./auth.repository.js";

export const SESSION_COOKIE = "fieldvisit_session";
export const sessionDuration = 7 * 24 * 60 * 60 * 1000;
export const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export async function authenticate(
  body: Record<string, unknown>,
  oldHash?: string,
  method: "google" | "email" = "google",
) {
  const config = requireAuthConfig();
  const token = str(body.accessToken, "Sign-in token", 8192);
  const supabase = createClient(config.url, config.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error && (!error.status || error.status >= 500))
    throw new HttpError(503, "Sign-in is temporarily unavailable. Try again.");
  const identity = data.user;
  if (
    error ||
    !identity?.email ||
    !identity.email_confirmed_at ||
    (method === "google" &&
      !identity.identities?.some(
        (link) =>
          link.provider === "google" &&
          typeof link.identity_data?.email === "string" &&
          link.identity_data.email.toLowerCase() ===
            identity.email?.toLowerCase(),
      ))
  ) {
    throw new HttpError(401, "Sign in with a verified email address.");
  }
  const address = email(identity.email);
  const invitationCode = str(body.invitation, "Invitation", 256, false);
  return transaction(async (db) => {
    const existing = await accounts.findAccount(db, identity.id, address);
    let account = existing.find((item) => item.subject === identity.id);
    if (invitationCode) {
      const invitation = existing.find((item) => item.email === address);
      if (
        account ||
        !invitation ||
        invitation.subject ||
        invitation.disabled_at ||
        !invitation.invitation_hash ||
        !invitation.invitation_expires ||
        invitation.invitation_expires.getTime() <= Date.now() ||
        digest(invitationCode) !== invitation.invitation_hash
      ) {
        throw new HttpError(
          403,
          "This invitation could not be accepted. Check your email address or ask your workspace owner for a new link.",
        );
      }
      await accounts.claimAccount(db, invitation.id, identity.id);
      await setTenant(db, invitation.org_id);
      await accounts.recordInvitationAccepted(db, invitation.org_id, invitation.id, address);
      account = invitation;
    } else if (!account) {
      if (existing.some((item) => item.email === address)) {
        throw new HttpError(
          403,
          "Open the invitation link from your workspace owner to sign in.",
        );
      }
      const signup =
        method === "email" && identity.user_metadata?.fieldvisit_signup;
      if (body.organization || signup?.organization) {
        const name = str(body.name || signup?.name, "Full name");
        const organization = str(
          body.organization || signup?.organization,
          "Company name",
        );
        const created = await accounts.createWorkspace(
          db,
          name,
          address,
          identity.id,
          organization,
        );
        return startSession(db, created.id, oldHash);
      } else {
        throw new HttpError(
          403,
          "Create a workspace or open your team invitation to continue.",
        );
      }
    }
    if (account.disabled_at)
      throw new HttpError(
        403,
        "Your workspace access is disabled. Contact your workspace owner.",
      );
    if (account.role === "technician") {
      await setTenant(db, account.org_id);
      if (account.employee_id === null)
        throw new HttpError(403, "Your field employee access is inactive.");
      const employee = await db.employee.findFirst({
        where: {
          id: account.employee_id,
          org_id: account.org_id,
          status: "Active",
        },
        select: { email: true },
      });
      if (!employee)
        throw new HttpError(403, "Your field employee access is inactive.");
      if (invitationCode && employee.email.toLowerCase() !== address)
        throw new HttpError(403, "Ask your workspace owner for a new invitation.");
    }
    if (body.revokeSessions === true)
      await accounts.deleteAccountSessions(db, account.id);
    return startSession(db, account.id, oldHash);
  });
}
async function startSession(
  db: Parameters<typeof accounts.saveSession>[0],
  id: number,
  oldHash?: string,
  method: "google" | "email" = "google",
) {
  if (oldHash) await accounts.deleteSession(db, oldHash);
  await accounts.deleteExpiredSessions(db);
  const token = randomBytes(32).toString("hex");
  await accounts.saveSession(
    db,
    digest(token),
    id,
    new Date(Date.now() + sessionDuration),
  );
  return token;
}
export function sessionProfile(token: string) {
  return accounts.findSession(database(), token);
}
export async function signOut(token?: string) {
  if (token) await accounts.deleteSession(database(), token);
}
export async function signOutEverywhere(user: User) {
  await accounts.deleteAccountSessions(database(), user.id);
}
export async function updateProfile(user: User, body: Record<string, unknown>) {
  await accounts.renameAccount(
    database(),
    user.id,
    str(body.name, "Full name"),
  );
}
