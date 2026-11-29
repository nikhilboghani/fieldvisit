import type { RequestHandler } from "express";
import { config } from "../../config.js";
import { currentUser } from "../../http.js";
import {
  authenticate,
  digest,
  sessionDuration,
  sessionProfile,
  SESSION_COOKIE,
  signOut,
  signOutEverywhere,
  updateProfile,
} from "./auth.service.js";

const cookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: config.secure,
  path: "/",
};
export const loadSession: RequestHandler = async (req, res, next) => {
  const token = req.headers.cookie
    ?.split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(SESSION_COOKIE + "="))
    ?.slice(SESSION_COOKIE.length + 1);
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    req.sessionHash = digest(token);
    req.user = await sessionProfile(req.sessionHash);
  }
  if (token && !req.user && !["/auth/google", "/auth/email"].includes(req.path))
    res.clearCookie(SESSION_COOKIE, cookie);
  next();
};
export const session: RequestHandler = (req, res) => {
  res.json({ user: req.user ?? null });
};
export const signIn =
  (method: "google" | "email"): RequestHandler =>
  async (req, res) => {
    const token = await authenticate(req.body, req.sessionHash, method);
    res.cookie(SESSION_COOKIE, token, { ...cookie, maxAge: sessionDuration });
    res.json({ ok: true });
  };
export const logout: RequestHandler = async (req, res) => {
  await signOut(req.sessionHash);
  res.clearCookie(SESSION_COOKIE, cookie);
  res.json({ ok: true });
};
export const logoutEverywhere: RequestHandler = async (req, res) => {
  await signOutEverywhere(currentUser(req));
  res.clearCookie(SESSION_COOKIE, cookie);
  res.json({ ok: true });
};
export const profile: RequestHandler = async (req, res) => {
  await updateProfile(currentUser(req), req.body);
  res.json({ ok: true });
};
