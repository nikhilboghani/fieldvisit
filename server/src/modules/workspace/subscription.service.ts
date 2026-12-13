import { HttpError, str, type User } from "../../http.js";
import { transaction, type Database } from "../../db.js";
import { config } from "../../config.js";
import { changeStripeCancellation } from "../platform/stripe-subscription.js";

export const subscriptionPlans = {
  starter: { label: "Starter", employees: 10, branches: 3, visitsPerMonth: 1_000 },
  growth: { label: "Growth", employees: 25, branches: 5, visitsPerMonth: 5_000 },
  scale: { label: "Scale", employees: 250, branches: 50, visitsPerMonth: 50_000 },
} as const;

export type SubscriptionPlan = keyof typeof subscriptionPlans;
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "suspended" | "cancelled";

export function planDetails(plan: string) {
  return subscriptionPlans[plan as SubscriptionPlan] ?? subscriptionPlans.starter;
}

export async function subscription(db: Database, orgId: number) {
  return db.organization.findUniqueOrThrow({
    where: { id: orgId },
    select: { subscription_plan: true, subscription_status: true, trial_ends_at: true, subscription_renews_at: true, subscription_cancel_at: true, billing_grace_days: true, subscription_past_due_at: true, stripe_customer_id: true, stripe_subscription_id: true },
  });
}

function requireOwner(user: User) {
  if (user.role !== "owner") throw new HttpError(403, "Only the workspace owner can manage billing.");
}

export function billing(user: User) {
  requireOwner(user);
  return transaction(async (db) => ({
    subscription: await subscription(db, user.org_id),
    plan: planDetails((await subscription(db, user.org_id)).subscription_plan),
    plans: Object.entries(subscriptionPlans).map(([id, details]) => ({ id, ...details })),
    events: await db.billingEvent.findMany({ where: { org_id: user.org_id }, orderBy: { occurred_at: "desc" }, take: 50 }),
    invoices: await db.billingInvoice.findMany({ where: { org_id: user.org_id }, orderBy: { created_at: "desc" }, take: 50, select: {
      id: true, status: true, amount_minor: true, currency: true, hosted_url: true, pdf_url: true,
      issued_at: true, due_at: true, paid_at: true, created_at: true,
    } }),
  }), user.org_id);
}

export async function createCheckout(user: User, body: Record<string, unknown>) {
  requireOwner(user);
  const plan = String(body.plan ?? "");
  if (!Object.hasOwn(subscriptionPlans, plan)) throw new HttpError(400, "Choose a valid subscription plan.");
  const interval = body.interval === "annual" ? "annual" : body.interval === "monthly" ? "monthly" : "";
  if (!interval) throw new HttpError(400, "Choose a monthly or annual billing interval.");
  if (!config.stripeSecretKey) throw new HttpError(503, "Online checkout is not configured yet. Contact the workspace administrator.");
  const priceKey = `${plan}${interval[0].toUpperCase()}${interval.slice(1)}` as keyof typeof config.stripePrices;
  const price = config.stripePrices[priceKey];
  if (!price) throw new HttpError(503, "This plan is not configured for online checkout yet.");
  const current = await transaction((db) => subscription(db, user.org_id), user.org_id);
  if (current.stripe_subscription_id && current.subscription_status !== "cancelled")
    throw new HttpError(409, "This workspace already has a paid subscription. Use Manage paid subscription in Billing.");
  const form = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": price,
    "line_items[0][quantity]": "1",
    "success_url": `${config.appOrigin}/settings/billing?checkout=success`,
    "cancel_url": `${config.appOrigin}/settings/billing?checkout=cancelled`,
    customer_email: user.email,
    "metadata[organization_id]": String(user.org_id),
    "metadata[plan]": plan,
    "metadata[interval]": interval,
    "subscription_data[metadata][organization_id]": String(user.org_id),
    "subscription_data[metadata][plan]": plan,
  });
  if (current.stripe_customer_id) {
    form.delete("customer_email");
    form.set("customer", current.stripe_customer_id);
  }
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.stripeSecretKey}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const result = await response.json().catch(() => null) as { url?: unknown; error?: { message?: unknown } } | null;
  if (!response.ok || typeof result?.url !== "string") throw new HttpError(502, typeof result?.error?.message === "string" ? result.error.message : "The payment provider could not start checkout.");
  await transaction(async (db) => {
    await db.billingEvent.create({ data: { org_id: user.org_id, kind: "subscription_changed", status: "Pending", reason: `Checkout started for ${plan} (${interval}).` } });
  }, user.org_id);
  return { url: result.url, plan, interval };
}

export async function createBillingPortal(user: User) {
  requireOwner(user);
  const current = await transaction((db) => subscription(db, user.org_id), user.org_id);
  if (!current.stripe_customer_id) throw new HttpError(409, "This workspace has no payment provider account yet.");
  if (!config.stripeSecretKey) throw new HttpError(503, "The payment provider is unavailable.");
  const response = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
    method: "POST", signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${config.stripeSecretKey}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      customer: current.stripe_customer_id,
      return_url: new URL("/settings/billing", config.appOrigin).href,
    }),
  }).catch(() => { throw new HttpError(502, "Could not reach the payment provider. Try again."); });
  const result = await response.json().catch(() => null) as { url?: unknown } | null;
  const url = typeof result?.url === "string" ? URL.parse(result.url) : null;
  if (!response.ok || url?.protocol !== "https:" || url.username || url.password)
    throw new HttpError(502, "The payment provider could not open the billing portal.");
  return { url: url.href };
}

export function requestCancellation(user: User, body: Record<string, unknown>) {
  requireOwner(user);
  const reason = str(body.reason, "Cancellation reason", 1200, true);
  return transaction(async (db) => {
    await db.$queryRaw`select id from fieldvisit.organizations where id=${user.org_id} for update`;
    const current = await subscription(db, user.org_id);
    if (current.subscription_status === "cancelled") throw new HttpError(409, "This subscription is already cancelled.");
    if (current.subscription_cancel_at) return { cancel_at: current.subscription_cancel_at.toISOString() };
    const provider = current.stripe_subscription_id && await changeStripeCancellation(current.stripe_subscription_id, true);
    const cancelAt = provider
      ? provider.cancelAt!
      : current.subscription_renews_at ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await db.organization.update({ where: { id: user.org_id }, data: {
      subscription_cancel_at: cancelAt, ...(provider && { subscription_renews_at: provider.renewsAt }),
    } });
    await db.billingEvent.create({ data: { org_id: user.org_id, kind: "cancellation_requested", reason, occurred_at: new Date() } });
    return { cancel_at: cancelAt.toISOString() };
  }, user.org_id);
}

export function resumeSubscription(user: User) {
  requireOwner(user);
  return transaction(async (db) => {
    await db.$queryRaw`select id from fieldvisit.organizations where id=${user.org_id} for update`;
    const current = await subscription(db, user.org_id);
    if (!current.subscription_cancel_at || current.subscription_status === "cancelled" || current.subscription_cancel_at <= new Date())
      throw new HttpError(409, "There is no upcoming cancellation to withdraw.");
    if (current.stripe_subscription_id) await changeStripeCancellation(current.stripe_subscription_id, false);
    await db.organization.update({ where: { id: user.org_id }, data: { subscription_cancel_at: null } });
    await db.billingEvent.create({ data: { org_id: user.org_id, kind: "cancellation_cancelled", reason: "Cancellation scheduled by the owner was withdrawn." } });
    return { cancel_at: null };
  }, user.org_id);
}

function active(status: string, trialEndsAt: Date | null) {
  return status === "active" || (status === "trialing" && (!trialEndsAt || trialEndsAt > new Date()));
}

export async function assertWorkspaceOperational(db: Database, orgId: number) {
  const current = await subscription(db, orgId);
  if (current.subscription_cancel_at && current.subscription_cancel_at <= new Date())
    throw new HttpError(402, "This subscription reached its cancellation date. Ask the workspace owner to renew it.");
  if (current.subscription_status === "past_due") {
    const deadline = current.subscription_past_due_at
      ? current.subscription_past_due_at.getTime() + current.billing_grace_days * 24 * 60 * 60 * 1000
      : 0;
    if (deadline > Date.now()) return current;
    throw new HttpError(402, "This workspace payment is overdue and its grace period has expired. Open Billing to renew it.");
  }
  if (!active(current.subscription_status, current.trial_ends_at))
    throw new HttpError(402, "This workspace subscription is not active. Ask the workspace owner to renew it.");
  return current;
}

export async function assertCanAddEmployee(db: Database, user: User) {
  const current = await assertWorkspaceOperational(db, user.org_id);
  const plan = planDetails(current.subscription_plan);
  const count = await db.employee.count({ where: { org_id: user.org_id, status: "Active" } });
  if (count >= plan.employees)
    throw new HttpError(402, `${plan.label} supports up to ${plan.employees} active field employees. Upgrade the workspace to add more.`);
}

export async function assertCanAddBranch(db: Database, user: User) {
  const current = await assertWorkspaceOperational(db, user.org_id);
  const plan = planDetails(current.subscription_plan);
  const count = await db.branch.count({ where: { org_id: user.org_id } });
  if (count >= plan.branches)
    throw new HttpError(402, `${plan.label} supports up to ${plan.branches} branches. Upgrade the workspace to add more.`);
}
