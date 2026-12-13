import { choose, HttpError, type User } from "../../http.js";
import { transaction, type Database } from "../../db.js";
import { subscriptionPlans, type SubscriptionPlan, type SubscriptionStatus } from "../workspace/subscription.service.js";

const statuses = ["trialing", "active", "past_due", "suspended", "cancelled"] as const;

function requirePlatformAdmin(user: User) {
  if (!user.platform_admin) throw new HttpError(403, "Platform administrator access is required.");
}

export function changeSubscription(user: User, orgId: number, body: Record<string, unknown>) {
  requirePlatformAdmin(user);
  const plan = choose(body.plan ?? "starter", Object.keys(subscriptionPlans) as SubscriptionPlan[], "Subscription plan");
  const status = choose(body.status ?? "active", statuses, "Subscription status");
  const date = body.renews_at == null || body.renews_at === "" ? null : new Date(String(body.renews_at));
  if (date && Number.isNaN(date.valueOf())) throw new HttpError(400, "Renewal date is invalid.");
  return transaction(async (db: Database) => {
    const existing = await db.organization.findUnique({ where: { id: orgId }, select: { id: true } });
    if (!existing) throw new HttpError(404, "Workspace not found.");
    await db.organization.update({
      where: { id: orgId },
      data: {
        subscription_plan: plan,
        subscription_status: status,
        subscription_renews_at: date,
        ...(status === "trialing" && { trial_ends_at: date ?? new Date(Date.now() + 14 * 24 * 60 * 60 * 1000) }),
        ...(status !== "trialing" && { trial_ends_at: null }),
      },
    });
    return { ok: true, plan, status };
  }, orgId);
}
