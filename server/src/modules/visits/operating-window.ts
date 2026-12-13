import type { Database } from "../../db.js";
export { operatingWindowWarning, siteOperatingWindowWarning } from "@fieldvisit/contracts/operating-window";

export async function workspaceOperatingWindow(db: Database, orgId: number) {
  const policy = await db.organization.findUniqueOrThrow({
    where: { id: orgId },
    select: { timezone: true, working_days: true, working_hours: true },
  });
  const hours = policy.working_hours;
  if (!Array.isArray(policy.working_days) || !hours || typeof hours !== "object" || Array.isArray(hours)
    || typeof hours.start !== "string" || typeof hours.end !== "string") return undefined;
  return { days: policy.working_days.filter((day): day is string => typeof day === "string"),
    opening: hours.start, closing: hours.end, timezone: policy.timezone };
}

