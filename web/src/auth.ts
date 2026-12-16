import { createClient } from "@supabase/supabase-js";
import { api } from "./lib";

interface SignInIntent {
  name?: string;
  organization?: string;
  invitation?: string;
}
const redirectUrl = new URL("/", location.origin);
const storageKey = "fieldvisit.sign-in";
const returnKey = "fieldvisit.sign-in-return";
const invitationKey = "fieldvisit.invitation";
const oauthStorageKey = "fieldvisit.oauth";
const url = new URL(location.href);
const incomingInvitation = url.searchParams.get("invite");
if (incomingInvitation) {
  sessionStorage.setItem(invitationKey, incomingInvitation);
  url.searchParams.delete("invite");
  history.replaceState(null, "", url);
}
export const getInvitation = () => sessionStorage.getItem(invitationKey);
export const clearInvitation = () => sessionStorage.removeItem(invitationKey);
const serviceUrl = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase =
  serviceUrl && publishableKey
    ? createClient(serviceUrl, publishableKey, {
        auth: {
          flowType: "pkce",
          detectSessionInUrl: false,
          autoRefreshToken: false,
          storage: sessionStorage,
          storageKey: oauthStorageKey,
        },
      })
    : null;

export const authConfigured = Boolean(supabase);
export const hasOAuthCallback =
  url.pathname === redirectUrl.pathname &&
  Boolean(sessionStorage.getItem(storageKey)) &&
  (url.searchParams.has("code") || url.searchParams.has("error"));
export const hasEmailCallback =
  url.pathname === redirectUrl.pathname &&
  !sessionStorage.getItem(storageKey) &&
  url.searchParams.has("code");

export function takeSignInReturn() {
  const target = sessionStorage.getItem(returnKey);
  sessionStorage.removeItem(returnKey);
  return target;
}

export async function beginGoogle(intent: SignInIntent = {}, returnTo?: string) {
  if (!supabase) throw new Error("Supabase sign-in is not configured.");
  sessionStorage.setItem(storageKey, JSON.stringify(intent));
  if (returnTo) sessionStorage.setItem(returnKey, returnTo);
  else sessionStorage.removeItem(returnKey);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: redirectUrl.toString(),
      queryParams: { prompt: "select_account" },
    },
  });
  if (error) {
    sessionStorage.removeItem(storageKey);
    sessionStorage.removeItem(returnKey);
    throw error;
  }
}
export async function finishGoogle() {
  if (!hasOAuthCallback) return;
  try {
    if (url.searchParams.has("error")) {
      throw new Error(
        url.searchParams.get("error") === "access_denied"
          ? "Google sign-in was cancelled. You can try again."
          : "Google sign-in could not finish. Please try again.",
      );
    }
    if (!supabase) throw new Error("Supabase sign-in is not configured.");
    const code = url.searchParams.get("code");
    if (!code) throw new Error("Google sign-in did not return a session.");
    const intent: SignInIntent = JSON.parse(
      sessionStorage.getItem(storageKey) || "{}",
    );
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.session)
      throw error || new Error("Google sign-in did not return a session.");
    try {
      await api("/auth/google", "POST", {
        ...intent,
        accessToken: data.session.access_token,
      });
      clearInvitation();
    } finally {
      // The Express session is the application session. Revoke this browser's OAuth refresh token.
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      sessionStorage.removeItem(oauthStorageKey);
    }
  } finally {
    sessionStorage.removeItem(storageKey);
  }
}

export async function finishEmail() {
  if (!hasEmailCallback) return;
  if (!supabase) throw new Error("Supabase sign-in is not configured.");
  const code = url.searchParams.get("code");
  if (!code) throw new Error("Email confirmation did not return a session.");
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session)
    throw error || new Error("Email confirmation did not return a session.");
  try {
    await api("/auth/email", "POST", {
      accessToken: data.session.access_token,
      invitation: getInvitation() || undefined,
    });
    clearInvitation();
  } finally {
    await clearSupabaseSession();
  }
  const cleanUrl = new URL(location.href);
  cleanUrl.searchParams.delete("code");
  history.replaceState(null, "", cleanUrl);
}

const emailToken = url.searchParams.get("token_hash");
const emailType = url.searchParams.get("type");
export const emailAction =
  emailToken && (emailType === "email" || emailType === "recovery")
    ? emailType
    : null;
if (emailAction) {
  const cleanUrl = new URL(location.href);
  cleanUrl.searchParams.delete("token_hash");
  cleanUrl.searchParams.delete("type");
  history.replaceState(null, "", cleanUrl);
}

function emailClient() {
  if (!supabase) throw new Error("Supabase sign-in is not configured.");
  return supabase;
}
async function clearSupabaseSession() {
  await emailClient()
    .auth.signOut({ scope: "local" })
    .catch(() => {});
  sessionStorage.removeItem(oauthStorageKey);
}
export async function signInWithEmail(
  email: string,
  password: string,
  invitation?: string,
) {
  const { data, error } = await emailClient().auth.signInWithPassword({
    email,
    password,
  });
  if (error?.code === "email_not_confirmed")
    throw new Error(
      "Check your email and confirm your address before signing in.",
    );
  if (error || !data.session)
    throw new Error(
      "Email or password is incorrect, or sign-in is temporarily unavailable.",
    );
  try {
    await api("/auth/email", "POST", {
      accessToken: data.session.access_token,
      invitation,
    });
    clearInvitation();
  } finally {
    await clearSupabaseSession();
  }
}
export async function registerWithEmail(
  email: string,
  password: string,
  intent: SignInIntent,
) {
  const signup = intent.organization
    ? { name: intent.name, organization: intent.organization }
    : undefined;
  const { data, error } = await emailClient().auth.signUp({
    email,
    password,
    options: { data: { fieldvisit_signup: signup } },
  });
  if (error) throw error;
  if (data.session) {
    await clearSupabaseSession();
    throw new Error(
      "Email confirmation is unavailable. Contact FieldVisit support before signing in.",
    );
  }
}
export async function requestPasswordReset(email: string) {
  const { error } = await emailClient().auth.resetPasswordForEmail(email);
  if (error) throw error;
}
export async function resendConfirmation(email: string) {
  const { error } = await emailClient().auth.resend({ type: "signup", email });
  if (error) throw error;
}
export async function confirmEmail() {
  if (!emailToken) throw new Error("This email confirmation link is invalid.");
  const { error } = await emailClient().auth.verifyOtp({
    token_hash: emailToken,
    type: "email",
  });
  if (error) throw error;
  await clearSupabaseSession();
}

let recoveryVerified = false;
export async function resetPassword(password: string) {
  if (!emailToken) throw new Error("This password reset link is invalid.");
  const client = emailClient();
  if (!recoveryVerified) {
    const { error } = await client.auth.verifyOtp({
      token_hash: emailToken,
      type: "recovery",
    });
    if (error) throw error;
    recoveryVerified = true;
  }
  const { error } = await client.auth.updateUser({ password });
  if (error) throw error;
  try {
    const { data } = await client.auth.getSession();
    if (data.session) {
      await api("/auth/email", "POST", {
        accessToken: data.session.access_token,
        revokeSessions: true,
      });
      await api("/auth/logout", "POST");
    }
  } finally {
    await clearSupabaseSession();
  }
}
