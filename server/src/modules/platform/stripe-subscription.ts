import { config } from "../../config.js";
import { HttpError } from "../../http.js";

export type StripeSubscription = {
  id?: string;
  cancel_at?: number | null;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  items?: { data?: { current_period_end?: number }[] };
};

export function stripeDate(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) return undefined;
  const date = new Date(value * 1000);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

export function stripePeriodEnd(value: StripeSubscription) {
  // FieldVisit Checkout creates a single recurring line item. Older webhook versions expose the end on the subscription.
  return stripeDate(value.items?.data?.[0]?.current_period_end) ?? stripeDate(value.current_period_end);
}

export async function changeStripeCancellation(id: string, cancelAtPeriodEnd: boolean) {
  if (!config.stripeSecretKey) throw new HttpError(503, "Payment provider access is required to change this subscription.");
  const response = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(id)}`, {
    method: "POST", signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${config.stripeSecretKey}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ cancel_at_period_end: String(cancelAtPeriodEnd) }),
  }).catch(() => { throw new HttpError(502, "Could not confirm the change with the payment provider. Try again."); });
  const result = await response.json().catch(() => null) as StripeSubscription | null;
  if (!response.ok || result?.id !== id || result.cancel_at_period_end !== cancelAtPeriodEnd)
    throw new HttpError(502, "The payment provider did not confirm the subscription change.");
  const renewsAt = stripePeriodEnd(result);
  const cancelAt = stripeDate(result.cancel_at) ?? (cancelAtPeriodEnd ? renewsAt : undefined);
  if (cancelAtPeriodEnd !== Boolean(cancelAt))
    throw new HttpError(502, "The payment provider did not confirm the cancellation date. Try again or contact support.");
  return { cancelAt: cancelAt ?? null, renewsAt };
}
