import { config } from "../../config.js";
import { database, transaction } from "../../db.js";

const day = 24 * 60 * 60 * 1000;

export async function processBillingRetries() {
  if (!config.stripeSecretKey) return 0;
  const organizations = await database().organization.findMany({ where: { stripe_customer_id: { not: null } }, select: { id: true } });
  let attempts = 0;
  for (const organization of organizations) {
    const due = await transaction((db) => db.billingInvoice.findMany({
      where: { org_id: organization.id, status: "failed", next_retry_at: { lte: new Date() }, retry_count: { lt: 3 } },
      take: 10,
      select: { id: true, provider_invoice_id: true, retry_count: true },
    }), organization.id);
    for (const invoice of due) {
      attempts++;
      let success = false;
      let reason = "Payment provider retry failed.";
      try {
        const response = await fetch(`https://api.stripe.com/v1/invoices/${encodeURIComponent(invoice.provider_invoice_id)}/pay`, {
          method: "POST",
          headers: { Authorization: `Bearer ${config.stripeSecretKey}`, "Content-Type": "application/x-www-form-urlencoded" },
          body: "",
        });
        const result = await response.json().catch(() => null) as { error?: { message?: unknown } } | null;
        success = response.ok;
        if (!success && typeof result?.error?.message === "string") reason = result.error.message;
      } catch (error) {
        reason = error instanceof Error ? error.message : reason;
      }
      const count = invoice.retry_count + 1;
      await transaction(async (db) => {
        await db.billingInvoice.update({ where: { id: invoice.id, org_id: organization.id }, data: {
          retry_count: count,
          last_retry_at: new Date(),
          next_retry_at: success || count >= 3 ? null : new Date(Date.now() + (count === 1 ? 3 : 7) * day),
          failure_reason: success ? "Payment retry sent; awaiting provider confirmation." : reason,
        } });
        await db.billingEvent.create({ data: {
          org_id: organization.id,
          kind: "payment_failed",
          status: success ? "Pending" : "Failed",
          amount_minor: null,
          reason: success ? `Automatic payment retry ${count} sent for invoice ${invoice.provider_invoice_id}.` : `Automatic payment retry ${count} failed: ${reason}`,
        } });
      }, organization.id);
    }
  }
  return attempts;
}
