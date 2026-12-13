import { createHmac, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { database, transaction } from "../../db.js";
import { config } from "../../config.js";
import { HttpError, int } from "../../http.js";
import { subscriptionPlans, type SubscriptionPlan } from "../workspace/subscription.service.js";
import { stripeDate, stripePeriodEnd } from "./stripe-subscription.js";

type StripeObject = {
  id: string;
  type: string;
  data?: { object?: StripeObject };
  metadata?: Record<string, unknown>;
  payment_status?: unknown;
  customer?: unknown;
  subscription?: unknown;
  parent?: { subscription_details?: { subscription?: unknown } };
  status?: unknown;
  items?: { data?: Array<{ price?: { id?: unknown }; current_period_end?: number }> };
  status_transitions?: { paid_at?: unknown };
  created?: unknown;
  due_date?: unknown;
  amount_paid?: unknown;
  amount_due?: unknown;
  currency?: unknown;
  hosted_invoice_url?: unknown;
  invoice_pdf?: unknown;
  last_finalization_error?: { message?: unknown };
  cancel_at?: number | null;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  trial_end?: unknown;
};

function safeInteger(value: unknown) {
  return Number.isSafeInteger(value) ? value as number : undefined;
}

function verifySignature(raw: Buffer, header: string | undefined) {
  if (!config.stripeWebhookSecret || !header) throw new HttpError(401, "Payment provider webhook is not configured or signed.");
  const parts = Object.fromEntries(header.split(",").map((part) => part.split("=", 2) as [string, string]));
  const timestamp = Number(parts.t);
  if (!Number.isSafeInteger(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300 || !parts.v1)
    throw new HttpError(401, "Payment provider webhook signature is expired or invalid.");
  const expected = createHmac("sha256", config.stripeWebhookSecret).update(`${timestamp}.${raw.toString("utf8")}`).digest("hex");
  const actual = Buffer.from(parts.v1, "hex");
  const calculated = Buffer.from(expected, "hex");
  if (actual.length !== calculated.length || !timingSafeEqual(actual, calculated)) throw new HttpError(401, "Payment provider webhook signature is invalid.");
}

function eventOrganization(event: StripeObject) {
  const metadata = event.data?.object?.metadata ?? {};
  const value = metadata.organization_id ?? metadata.org_id;
  return value == null ? null : int(value, "Organization");
}

export const webhook: RequestHandler = async (req, res) => {
  if (!Buffer.isBuffer(req.body)) throw new HttpError(415, "Payment provider webhook requires a raw JSON body.");
  verifySignature(req.body, req.get("Stripe-Signature"));
  let event: StripeObject;
  try {
    const parsed: unknown = JSON.parse(req.body.toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    event = parsed as StripeObject;
  } catch { throw new HttpError(400, "Payment provider webhook JSON is invalid."); }
  if (typeof event.id !== "string" || typeof event.type !== "string") throw new HttpError(400, "Payment provider webhook event is invalid.");
  const relevant = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded", "invoice.paid", "invoice.payment_failed", "customer.subscription.updated", "customer.subscription.deleted"]);
  if (!relevant.has(event.type)) { res.json({ received: true, ignored: true }); return; }
  const object: StripeObject = event.data?.object ?? { id: "", type: "" };
  const checkoutEvent = event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded";
  if (checkoutEvent && !["paid", "no_payment_required"].includes(String(object.payment_status))) {
    res.json({ received: true, ignored: true });
    return;
  }
  let orgId = eventOrganization(event);
  if (!orgId && typeof object.customer === "string") orgId = (await database().organization.findFirst({ where: { stripe_customer_id: object.customer }, select: { id: true } }))?.id ?? null;
  if (!orgId && typeof object.subscription === "string") orgId = (await database().organization.findFirst({ where: { stripe_subscription_id: object.subscription }, select: { id: true } }))?.id ?? null;
  if (!orgId) throw new HttpError(400, "Payment event is not linked to a FieldVisit organization.");
  await transaction(async (db) => {
    await db.$queryRaw`select id from fieldvisit.organizations where id=${orgId} for update`;
    const current = await db.organization.findUniqueOrThrow({
      where: { id: orgId }, select: { subscription_status: true, stripe_subscription_id: true, subscription_past_due_at: true },
    });
    const duplicate = await db.billingEvent.findFirst({ where: { org_id: orgId, provider_event_id: event.id }, select: { id: true } });
    if (duplicate) return;
    const subscriptionEvent = event.type.startsWith("customer.subscription.");
    const providerSubscription = subscriptionEvent ? object.id : object.subscription ?? object.parent?.subscription_details?.subscription;
    const stripeSubscriptionId = typeof providerSubscription === "string" ? providerSubscription : undefined;
    const appliesToCurrent = !current.stripe_subscription_id || !stripeSubscriptionId ||
      current.stripe_subscription_id === stripeSubscriptionId ||
      (checkoutEvent && current.subscription_status === "cancelled");
    const status = event.type === "invoice.payment_failed" ? "past_due"
      : event.type === "customer.subscription.deleted" ? "cancelled"
      : event.type === "customer.subscription.updated" && ["past_due", "unpaid", "canceled", "incomplete_expired"].includes(String(object.status)) ? (object.status === "canceled" ? "cancelled" : "past_due")
      : subscriptionEvent && object.status === "trialing" ? "trialing"
      : subscriptionEvent && ["incomplete", "paused"].includes(String(object.status)) ? "suspended"
      : "active";
    const kind = event.type === "invoice.payment_failed" ? "payment_failed"
      : event.type === "invoice.paid" ? "payment_succeeded"
      : event.type === "customer.subscription.deleted" ? "subscription_cancelled"
      : checkoutEvent ? "subscription_started" : "subscription_changed";
    if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
      const invoiceId = typeof object.id === "string" ? object.id : "";
      if (invoiceId) {
        const paidAt = object.status_transitions?.paid_at ? new Date(Number(object.status_transitions.paid_at) * 1000) : null;
        const issuedAt = safeInteger(object.created) === undefined ? null : new Date(safeInteger(object.created)! * 1000);
        const dueAt = safeInteger(object.due_date) === undefined ? null : new Date(safeInteger(object.due_date)! * 1000);
        const amountPaid = safeInteger(object.amount_paid);
        const amountDue = safeInteger(object.amount_due);
        await db.billingInvoice.upsert({
          where: { org_id_provider_invoice_id: { org_id: orgId, provider_invoice_id: invoiceId } },
          create: {
            org_id: orgId, provider_invoice_id: invoiceId,
            status: event.type === "invoice.paid" ? "paid" : "failed",
            amount_minor: amountPaid ?? amountDue ?? 0,
            currency: typeof object.currency === "string" ? object.currency.toUpperCase() : "INR",
            hosted_url: typeof object.hosted_invoice_url === "string" ? object.hosted_invoice_url : "",
            pdf_url: typeof object.invoice_pdf === "string" ? object.invoice_pdf : "",
            issued_at: issuedAt, due_at: dueAt, paid_at: paidAt,
            next_retry_at: event.type === "invoice.payment_failed" ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null,
            failure_reason: event.type === "invoice.payment_failed" && typeof object.last_finalization_error?.message === "string" ? object.last_finalization_error.message : "",
          },
          update: {
            status: event.type === "invoice.paid" ? "paid" : "failed",
            amount_minor: amountPaid ?? amountDue ?? 0,
            hosted_url: typeof object.hosted_invoice_url === "string" ? object.hosted_invoice_url : "",
            pdf_url: typeof object.invoice_pdf === "string" ? object.invoice_pdf : "",
            issued_at: issuedAt, due_at: dueAt, paid_at: paidAt,
            next_retry_at: event.type === "invoice.payment_failed" ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null,
            ...(event.type === "invoice.paid" && { retry_count: 0, failure_reason: "" }),
          },
        });
      }
    }
    const metadata = object.metadata ?? {};
    const price = subscriptionEvent ? object.items?.data?.[0]?.price?.id : undefined;
    const planByPrice = typeof price === "string" && price
      ? (Object.keys(subscriptionPlans) as SubscriptionPlan[]).find((plan) =>
        config.stripePrices[`${plan}Monthly`] === price || config.stripePrices[`${plan}Annual`] === price)
      : undefined;
    const requestedPlan = planByPrice ?? (typeof metadata.plan === "string" && Object.hasOwn(subscriptionPlans, metadata.plan) ? metadata.plan : undefined);
    const cancelledAlready = current.subscription_status === "cancelled" &&
      !(checkoutEvent && stripeSubscriptionId && stripeSubscriptionId !== current.stripe_subscription_id);
    const checkoutAlreadyLinked = checkoutEvent && stripeSubscriptionId && current.stripe_subscription_id === stripeSubscriptionId;
    if (appliesToCurrent && !cancelledAlready && !checkoutAlreadyLinked) {
      const periodEnd = subscriptionEvent ? stripePeriodEnd(object) : undefined;
      const cancelAt = subscriptionEvent
        ? stripeDate(object.cancel_at) ?? (object.cancel_at_period_end === true ? periodEnd : undefined)
        : undefined;
      await db.organization.update({ where: { id: orgId }, data: {
        subscription_status: status,
        ...(requestedPlan && (subscriptionEvent || checkoutEvent) && { subscription_plan: requestedPlan }),
        ...(typeof object.customer === "string" && { stripe_customer_id: object.customer }),
        ...(typeof stripeSubscriptionId === "string" && { stripe_subscription_id: stripeSubscriptionId }),
        ...(periodEnd && { subscription_renews_at: periodEnd }),
        ...(cancelAt && { subscription_cancel_at: cancelAt }),
        ...((checkoutEvent || (event.type === "customer.subscription.updated" &&
          object.cancel_at_period_end === false && object.cancel_at == null)) && { subscription_cancel_at: null }),
        ...(status === "trialing" && { trial_ends_at: stripeDate(object.trial_end) }),
        ...(status === "active" && { subscription_past_due_at: null }),
        ...(status === "past_due" && !current.subscription_past_due_at && { subscription_past_due_at: new Date() }),
      } });
    }
    await db.billingEvent.create({ data: {
      org_id: orgId, kind, status: "Recorded", provider_event_id: event.id,
      amount_minor: safeInteger(object.amount_paid) ?? safeInteger(object.amount_due) ?? null,
      currency: typeof object.currency === "string" ? object.currency.toUpperCase() : "INR",
      reason: `Stripe event ${event.type}.`,
    } });
  }, orgId);
  res.json({ received: true });
};
