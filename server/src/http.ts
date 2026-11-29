import type {
  Request,
  Response,
  NextFunction,
  ErrorRequestHandler,
} from "express";

import type { SessionUser } from "@fieldvisit/contracts";
export type User = SessionUser;
declare global {
  namespace Express {
    interface Request {
      user?: User;
      sessionHash?: string;
    }
  }
}
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function currentUser(req: Request) {
  if (!req.user) throw new HttpError(401, "Sign in to continue.");
  return req.user;
}
export function requireUser(req: Request, _res: Response, next: NextFunction) {
  currentUser(req);
  next();
}
export function requireWrite(user: User, ownerOnly = false) {
  if (user.role === "viewer" || (ownerOnly && user.role !== "owner"))
    throw new HttpError(403, "You do not have access to make this change.");
}
export function branchAccess(user: User, branch: number) {
  if (user.branch_id !== null && user.branch_id !== branch)
    throw new HttpError(404, "Record not found.");
}
export const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error.code === "23505" || error.code === "P2002") {
    res
      .status(409)
      .json({ error: "A record already uses that name or email." });
    return;
  }
  if (
    error.code === "P2034" ||
    ["40P01", "40001"].includes(error.meta?.code ?? error.code)
  ) {
    res.status(409).json({
      error: "Another change was made at the same time. Reload and try again.",
    });
    return;
  }
  const status = Number(error.status) || 500;
  if (status === 500) console.error(error);
  res.status(status).json({
    error:
      status === 500
        ? "FieldVisit could not complete the request."
        : error.message,
  });
};
export function str(
  value: unknown,
  label: string,
  max = 150,
  required = true,
): string {
  if (typeof value !== "string" && (value != null || required))
    throw new HttpError(400, label + " is required.");
  const result = typeof value === "string" ? value.trim() : "";
  if (required && !result) throw new HttpError(400, label + " is required.");
  if (result.length > max) throw new HttpError(400, label + " is too long.");
  return result;
}
export function int(
  value: unknown,
  label: string,
  min = 1,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    String(value).trim() === ""
  )
    throw new HttpError(400, label + " is required.");
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < min || result > max)
    throw new HttpError(400, label + " is invalid.");
  return result;
}
export function choose<T extends string>(
  value: unknown,
  values: readonly T[],
  label: string,
): T {
  if (!values.includes(value as T))
    throw new HttpError(400, label + " is invalid.");
  return value as T;
}
export function email(value: unknown): string {
  const result = str(value, "Email", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result))
    throw new HttpError(400, "Enter a valid email address.");
  return result;
}
export function isoDate(value: unknown): string {
  const result = str(value, "Scheduled time", 24);
  if (new Date(result).toJSON() !== result)
    throw new HttpError(400, "Scheduled time is invalid.");
  return result;
}
export function timeZone(value: unknown): string {
  const zone = str(value, "Time zone");
  try {
    new Intl.DateTimeFormat("en-IN", { timeZone: zone });
  } catch {
    throw new HttpError(400, "Time zone is invalid.");
  }
  return zone;
}
