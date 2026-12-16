import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import http from "node:http";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHmac } from "node:crypto";
import { mock } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { migrations } from "../src/database-migrations.ts";

const sql = await PGlite.create();
for (const [migration] of migrations)
  await sql.exec(await readFile(new URL("../supabase/migrations/" + migration, import.meta.url), "utf8"));
await sql.exec(await readFile(new URL("../supabase/runtime-role.sql", import.meta.url), "utf8"));
await sql.exec("set role fieldvisit_app");
const pgServer = new PGLiteSocketServer({ db: sql, port: 0 });
await pgServer.start();
process.env.DATABASE_URL =
  "postgresql://fieldvisit_app@" + pgServer.getServerConn() + "/postgres";
process.env.DATABASE_POOL_SIZE = "1";
process.env.APP_ORIGIN = "http://127.0.0.1:5173";
process.env.STRIPE_WEBHOOK_SECRET = "test-stripe-secret";
const identities = {
  owner: ["11111111-1111-4111-8111-111111111111", "owner@example.test"],
  manager: ["22222222-2222-4222-8222-222222222222", "manager@example.test"],
  other: ["33333333-3333-4333-8333-333333333333", "other@example.test"],
  platform: ["44444444-4444-4444-8444-444444444444", "platform@example.test"],
  field: ["66666666-6666-4666-8666-666666666666", "field@example.test"],
  browser: ["77777777-7777-4777-8777-777777777777", "browser@example.test"],
  closure: ["88888888-8888-4888-8888-888888888888", "closure@example.test"],
  unverified: [
    "55555555-5555-4555-8555-555555555555",
    "unverified@example.test",
  ],
};
const oauth = http
  .createServer(async (req, res) => {
    const token = req.headers.authorization?.split(" ")[1];
    const match = identities[token];
    res.setHeader("Content-Type", "application/json");
    if (
      token === "test-service-key" &&
      (req.url === "/auth/v1/admin/users" ||
        req.url === "/auth/v1/admin/users/" + identities.platform[0])
    ) {
      const [id, email] = identities.platform;
      if (req.method === "POST") {
        let payload = "";
        for await (const chunk of req) payload += chunk;
        const body = JSON.parse(payload);
        if (body.email !== email || !body.email_confirm || !body.password) {
          res.statusCode = 422;
          res.end(JSON.stringify({ msg: "Bad seed input" }));
          return;
        }
      }
      res.end(
        JSON.stringify({
          id,
          email,
          email_confirmed_at: new Date().toISOString(),
        }),
      );
      return;
    }
    if (req.url !== "/auth/v1/user" || !match) {
      res.statusCode = 401;
      res.end(JSON.stringify({ msg: "Unauthorized" }));
      return;
    }
    const [id, email] = match;
    res.end(
      JSON.stringify({
        id,
        email,
        email_confirmed_at:
          token === "unverified" ? null : new Date().toISOString(),
        identities: [
          {
            provider: token === "platform" ? "email" : "google",
            identity_data: { email },
          },
        ],
      }),
    );
  })
  .listen(0, "127.0.0.1");
await once(oauth, "listening");
process.env.SUPABASE_URL = "http://127.0.0.1:" + oauth.address().port;
process.env.SUPABASE_PUBLISHABLE_KEY = "test-key";
process.env.GEOAPIFY_API_KEY = "autocomplete-test-key";
try {
  await sql.exec("reset role");
  const seed = promisify(execFile);
  const seedEnv = {
    ...process.env,
    ADMIN_DATABASE_URL:
      "postgresql://postgres@" + pgServer.getServerConn() + "/postgres",
    SUPABASE_SECRET_KEY: "test-service-key",
    PLATFORM_ADMIN_EMAIL: "platform@example.test",
    PLATFORM_ADMIN_PASSWORD: "local-fixture-password",
  };
  await seed(
    process.execPath,
    ["--import", "tsx", "src/seed-platform-admin.ts"],
    { env: seedEnv },
  );
  await seed(
    process.execPath,
    ["--import", "tsx", "src/seed-platform-admin.ts"],
    { env: seedEnv },
  );
  assert.equal(
    (
      await sql.query(
        "select count(*)::int as total from fieldvisit.platform_admins",
      )
    ).rows[0].total,
    1,
  );
  await sql.exec("set role fieldvisit_app");
} catch (error) {
  oauth.close();
  await pgServer.stop();
  await sql.close();
  throw error;
}
const { createApp } = await import("../src/app.ts");
const { config } = await import("../src/config.ts");
const { database, transaction } = await import("../src/db.ts");
const { processNotificationJobs } = await import("../src/modules/visits/notifications.ts");
const { processScheduledReports } = await import("../src/modules/visits/scheduled-reports.ts");
const { assertWorkspaceOperational } = await import("../src/modules/workspace/subscription.service.ts");
const { processBillingRetries } = await import("../src/modules/platform/billing-retries.ts");
const { processEvidenceRetention } = await import("../src/modules/workspace/retention.ts");
const app = createApp().listen(0, "127.0.0.1");
await once(app, "listening");
const base = "http://127.0.0.1:" + app.address().port;
let cookie = "";
async function request(
  path,
  {
    body,
    method = body ? "POST" : "GET",
    status = 200,
    origin = process.env.APP_ORIGIN,
    useCookie = cookie,
  } = {},
) {
  const response = await fetch(base + "/api" + path, {
    method,
    headers: {
      cookie: useCookie,
      origin,
      ...(body && { "Content-Type": "application/json" }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  assert.equal(response.status, status, path + " " + JSON.stringify(data));
  return { data, cookie: response.headers.get("set-cookie")?.split(";")[0] };
}
try {
  const [role] = await database().$queryRaw`select current_user`;
  assert.equal(role.current_user, "fieldvisit_app");
  assert.equal((await request("/ready")).data.ok, true);
  await sql.exec("reset role");
  await sql.exec("revoke delete on fieldvisit.visit_notifications from fieldvisit_app");
  await sql.exec("set role fieldvisit_app");
  try {
    assert.equal((await request("/ready", { status: 503 })).data.ok, false);
    assert.equal((await request("/health")).data.ok, true);
  } finally {
    await sql.exec("reset role");
    await sql.exec("grant delete on fieldvisit.visit_notifications to fieldvisit_app");
    await sql.exec("set role fieldvisit_app");
  }
  assert.equal((await request("/ready")).data.ok, true);
  await request("/workspace", { status: 401 });
  await request("/auth/google", {
    body: { accessToken: "owner" },
    origin: "https://example.test",
    status: 403,
  });
  await request("/auth/logout", {
    body: {},
    origin: "http://localhost:3001",
    status: 403,
  });
  await request("/auth/google", {
    body: { accessToken: "owner" },
    status: 403,
  });
  const created = await request("/auth/google", {
    origin: "http://localhost:5173",
    body: {
      accessToken: "owner",
      name: "Ravi",
      organization: "Field Services",
    },
  });
  cookie = created.cookie;
  assert.match(cookie, /fieldvisit_session=/);
  const ownerCookie = cookie;
  const { data: first } = await request("/workspace");
  assert.equal(first.user.role, "owner");
  assert.equal(first.branches.length, 1);
  const branch = first.branches[0].id;
  await request("/branches/" + branch, {
    method: "PATCH", body: { name: first.branches[0].name, branch_code: "mumbai-main",
      dispatch_contact_name: "Dispatch desk", dispatch_phone: "+91 22 1234 5678" },
  });
  const { data: secondary } = await request("/branches", {
    body: { name: "Pune" },
    status: 201,
  });
  const { data: worker } = await request("/employees", {
    body: { name: "Technician", branch_id: branch, phone: "+91 22 1234 5678 ext 324", employee_code: "tech-014" },
    status: 201,
  });
  const { data: invalidPhone } = await request("/employees", {
    body: { name: "Invalid phone", branch_id: branch, phone: "jdsfsbsfjs" }, status: 400,
  });
  assert.ok(invalidPhone.fields.phone);
  const { data: shortPhone } = await request("/customers", {
    body: { name: "Invalid phone", branch_id: branch, phone: "12345" }, status: 400,
  });
  assert.ok(shortPhone.fields.phone);
  const invalidSites = await request("/customers", {
    body: { name: "Rollback customer", branch_id: branch, locations: [
      { name: "Rollback site", address: "First street" },
      { name: "Bad site", address: "Second street", radius: 2 },
    ] }, status: 400,
  });
  assert.ok(invalidSites.data.fields["locations.1.radius"]);
  const afterRollback = (await request("/workspace")).data;
  assert.ok(!afterRollback.customers.some(row => row.name === "Rollback customer"));
  assert.ok(!afterRollback.locations.some(row => row.name === "Rollback site"));
  const { data: duplicateCode } = await request("/employees", {
    body: { name: "Another technician", branch_id: secondary.id, employee_code: "TECH-014" }, status: 409,
  });
  assert.ok(duplicateCode.fields.employee_code);
  const employeeProfile = (await request("/workspace")).data.employees.find((row) => row.id === worker.id);
  assert.equal(employeeProfile.phone, "+91 22 1234 5678 #324");
  assert.equal(employeeProfile.employee_code, "TECH-014");
  const { data: customer } = await request("/customers", {
    body: { name: "Factory", branch_id: branch, customer_code: "CUST-FACTORY", category: "Industrial" },
    status: 201,
  });
  const { data: location } = await request("/locations", {
    body: { customer_id: customer.id, name: "Main office", address: "Mumbai", latitude: 19.076, longitude: 72.8777,
      site_contact_name: "Site supervisor", site_contact_phone: "+91 98765 43210", arrival_instructions: "Enter Gate 2 and check in with security.",
      operating_hours: "Mon–Fri 09:00–17:00" },
    status: 201,
  });
  const { data: workflow } = await request("/workflows", {
    body: { name: "Inspection", checklist: "Check filter" },
    status: 201,
  });
  const scheduled = {
    location_id: location.id,
    employee_id: worker.id,
    workflow_id: workflow.id,
    scheduled_at: "2027-02-12T04:30:00.000Z",
    work_order_reference: "WO-2026-0142",
  };
  const siteProfile = { customer_id: customer.id, name: "Main office", address: "Mumbai", latitude: 19.076, longitude: 72.8777 };
  await request("/locations/" + location.id, { method: "PATCH", body: { ...siteProfile, status: "Inactive" } });
  const { data: closedSite } = await request("/visits", { body: scheduled, status: 400 });
  assert.ok(closedSite.fields.location_id);
  await request("/locations/" + location.id, { method: "PATCH", body: { ...siteProfile, status: "Active" } });
  const { data: series } = await request("/visits", {
    body: { ...scheduled, occurrences: 2, interval_days: 7 },
    status: 201,
  });
  assert.equal(series.ids.length, 2);
  const visit = series.ids[0];
  await request("/visits", { body: scheduled, status: 409 });
  await request("/workflows/" + workflow.id, {
    method: "PATCH",
    body: { name: "Inspection", checklist: "New checklist", requires_photo: true, requires_signature: true },
  });
  await request("/visits/" + visit, {
    method: "PATCH",
    body: {
      action: "reschedule",
      version: 1,
      reason: "Customer requested",
      scheduled_at: "2027-02-15T04:30:00.000Z",
    },
  });
  await request("/visits/" + visit, {
    method: "PATCH",
    body: { action: "cancel", version: 1, reason: "Duplicate" },
    status: 409,
  });
  const { data: detail } = await request("/visits/" + visit);
  assert.equal(detail.activity[0].action, "Visit rescheduled");
  const { data: followup } = await request("/followups", {
    body: { visit_id: visit, action: "Confirm parts", due: "2027-02-28" },
    status: 201,
  });
  await request("/followups/" + followup.id, {
    method: "PATCH",
    body: { status: "In progress" },
  });
  const { data: ownerWorkspace } = await request("/workspace");
  assert.equal(ownerWorkspace.subscription.plan, "starter");
  assert.equal(
    ownerWorkspace.visits.find((row) => row.id === visit).checklist,
    "Check filter",
  );
  assert.equal(ownerWorkspace.followups[0].due, "2027-02-28");
  const billingBefore = await request("/organization/billing", { useCookie: ownerCookie });
  assert.equal(billingBefore.data.subscription.subscription_plan, "starter");
  const stripeEvent = JSON.stringify({ id: "evt_test_invoice_paid", type: "invoice.paid", data: { object: { id: "in_test_001", metadata: { organization_id: ownerWorkspace.user.org_id }, amount_paid: 1200, currency: "inr", created: Math.floor(Date.now() / 1000), hosted_invoice_url: "https://billing.example.test/in_test_001", invoice_pdf: "https://billing.example.test/in_test_001.pdf", status_transitions: { paid_at: Math.floor(Date.now() / 1000) } } } });
  const stripeTimestamp = Math.floor(Date.now() / 1000);
  const stripeSignature = createHmac("sha256", "test-stripe-secret").update(`${stripeTimestamp}.${stripeEvent}`).digest("hex");
  const stripeWebhook = () => fetch(base + "/api/billing/webhook", { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${stripeTimestamp},v1=${stripeSignature}` }, body: stripeEvent });
  assert.equal((await stripeWebhook()).status, 200);
  assert.equal((await stripeWebhook()).status, 200);
  const billingAfterPayment = (await request("/organization/billing", { useCookie: ownerCookie })).data;
  assert.equal(billingAfterPayment.events[0].kind, "payment_succeeded");
  assert.equal(billingAfterPayment.invoices[0].status, "paid");
  assert.equal(billingAfterPayment.invoices[0].amount_minor, 1200);
  const stripeKey = config.stripeSecretKey;
  const stripePrices = { ...config.stripePrices };
  config.stripeSecretKey = "sk_test_checkout";
  config.stripePrices.growthMonthly = "price_growth_monthly";
  const liveFetchForCheckout = globalThis.fetch;
  const checkoutProvider = mock.method(globalThis, "fetch", (input, options) => {
    if (new URL(input).hostname !== "api.stripe.com") return liveFetchForCheckout(input, options);
    assert.equal(options.headers.Authorization, "Bearer sk_test_checkout");
    assert.equal(options.body.get("subscription_data[metadata][organization_id]"), String(first.user.org_id));
    return Promise.resolve(Response.json({ id: "cs_test_001", url: "https://checkout.stripe.test/cs_test_001", customer: "cus_test_001" }));
  });
  try {
    const checkout = await request("/organization/billing/checkout", { useCookie: ownerCookie, body: { plan: "growth", interval: "monthly" } });
    assert.equal(checkout.data.url, "https://checkout.stripe.test/cs_test_001");
    assert.equal(checkout.data.plan, "growth");
    assert.equal((await request("/organization/billing", { useCookie: ownerCookie })).data.events[0].status, "Pending");
  } finally {
    config.stripeSecretKey = stripeKey;
    Object.assign(config.stripePrices, stripePrices);
    checkoutProvider.mock.restore();
  }
  const failedEvent = JSON.stringify({ id: "evt_test_invoice_failed", type: "invoice.payment_failed", data: { object: { id: "in_test_failed", customer: "cus_test_001", metadata: { organization_id: ownerWorkspace.user.org_id }, amount_due: 1200, currency: "inr" } } });
  const failedTimestamp = Math.floor(Date.now() / 1000);
  const failedSignature = createHmac("sha256", "test-stripe-secret").update(`${failedTimestamp}.${failedEvent}`).digest("hex");
  assert.equal((await fetch(base + "/api/billing/webhook", { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${failedTimestamp},v1=${failedSignature}` }, body: failedEvent })).status, 200);
  await transaction((db) => db.billingInvoice.update({ where: { org_id_provider_invoice_id: { org_id: ownerWorkspace.user.org_id, provider_invoice_id: "in_test_failed" } }, data: { next_retry_at: new Date(Date.now() - 60_000) } }), ownerWorkspace.user.org_id);
  const retryKey = config.stripeSecretKey;
  config.stripeSecretKey = "sk_test_retry";
  const liveFetchForRetry = globalThis.fetch;
  const retryProvider = mock.method(globalThis, "fetch", (input, options) => {
    if (new URL(input).hostname !== "api.stripe.com") return liveFetchForRetry(input, options);
    assert.match(new URL(input).pathname, /\/v1\/invoices\/in_test_failed\/pay$/);
    return Promise.resolve(Response.json({ id: "in_test_failed", status: "open" }));
  });
  try {
    assert.equal(await processBillingRetries(), 1);
    const retriedInvoice = await transaction(async (db) => {
      const invoice = await db.billingInvoice.findFirstOrThrow({ where: { org_id: ownerWorkspace.user.org_id, provider_invoice_id: "in_test_failed" }, select: { id: true } });
      return db.billingInvoice.findUniqueOrThrow({ where: { id: invoice.id }, select: { retry_count: true, next_retry_at: true, failure_reason: true } });
    }, ownerWorkspace.user.org_id);
    assert.equal(retriedInvoice.retry_count, 1);
    assert.equal(retriedInvoice.next_retry_at, null);
    assert.match(retriedInvoice.failure_reason, /awaiting provider confirmation/);
  } finally {
    config.stripeSecretKey = retryKey;
    retryProvider.mock.restore();
  }
  await database().organization.update({ where: { id: ownerWorkspace.user.org_id }, data: { subscription_status: "past_due", subscription_past_due_at: new Date(), billing_grace_days: 7 } });
  await transaction((db) => assertWorkspaceOperational(db, ownerWorkspace.user.org_id), ownerWorkspace.user.org_id);
  await database().organization.update({ where: { id: ownerWorkspace.user.org_id }, data: { subscription_past_due_at: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) } });
  await assert.rejects(() => transaction((db) => assertWorkspaceOperational(db, ownerWorkspace.user.org_id), ownerWorkspace.user.org_id), /grace period has expired/);
  await database().organization.update({ where: { id: ownerWorkspace.user.org_id }, data: { subscription_status: "active", subscription_past_due_at: null } });
  const cancellation = await request("/organization/billing/cancel", {
    method: "POST", useCookie: ownerCookie, body: { reason: "Testing the owner cancellation workflow." },
  });
  assert.ok(cancellation.data.cancel_at);
  const billingAfterCancel = await request("/organization/billing", { useCookie: ownerCookie });
  assert.equal(billingAfterCancel.data.events[0].kind, "cancellation_requested");
  await request("/organization/billing/resume", { method: "POST", useCookie: ownerCookie, body: {} });
  assert.equal((await request("/organization/billing", { useCookie: ownerCookie })).data.subscription.subscription_cancel_at, null);
  const stripeSubscriptionId = "sub_test_lifecycle";
  const billingPeriodEnd = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  async function sendBillingEvent(id, type, object) {
    const timestamp = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({ id, type, data: { object: {
      ...object, metadata: { organization_id: first.user.org_id },
    } } });
    const signature = createHmac("sha256", "test-stripe-secret").update(`${timestamp}.${payload}`).digest("hex");
    const response = await fetch(base + "/api/billing/webhook", {
      method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${timestamp},v1=${signature}` },
      body: payload,
    });
    assert.equal(response.status, 200);
    return response.json();
  }
  const billingState = async () => (await request("/organization/billing", { useCookie: ownerCookie })).data.subscription;
  assert.equal((await sendBillingEvent("evt_unpaid_checkout", "checkout.session.completed", {
    payment_status: "unpaid", subscription: stripeSubscriptionId,
  })).ignored, true);
  assert.equal((await billingState()).stripe_subscription_id, null);
  await sendBillingEvent("evt_paid_checkout", "checkout.session.async_payment_succeeded", {
    payment_status: "paid", subscription: stripeSubscriptionId, customer: "cus_test_001",
  });
  assert.equal((await billingState()).stripe_subscription_id, stripeSubscriptionId);
  const liveFetchForCancellation = globalThis.fetch;
  const providerChanges = [];
  let providerFailure = true;
  config.stripeSecretKey = "sk_test_lifecycle";
  config.stripePrices.growthMonthly = "price_growth_monthly";
  config.stripePrices.starterMonthly = "price_starter_monthly";
  const subscriptionProvider = mock.method(globalThis, "fetch", (input, options) => {
    const url = new URL(input);
    if (url.hostname !== "api.stripe.com") return liveFetchForCancellation(input, options);
    if (url.pathname === "/v1/billing_portal/sessions") {
      assert.equal(options.body.get("customer"), "cus_test_001");
      assert.match(options.body.get("return_url"), /\/settings\/billing$/);
      return Promise.resolve(Response.json({ url: "https://billing.stripe.test/session" }));
    }
    assert.equal(url.pathname, "/v1/subscriptions/" + stripeSubscriptionId);
    const scheduled = options.body.get("cancel_at_period_end");
    providerChanges.push(scheduled);
    if (providerFailure) return Promise.resolve(Response.json({}, { status: 500 }));
    return Promise.resolve(Response.json({
      id: stripeSubscriptionId, cancel_at_period_end: scheduled === "true",
      items: { data: [{ current_period_end: billingPeriodEnd }] }, cancel_at: null,
    }));
  });
  try {
    const portal = await request("/organization/billing/portal", { useCookie: ownerCookie, body: {} });
    assert.equal(portal.data.url, "https://billing.stripe.test/session");
    await request("/organization/billing/checkout", {
      useCookie: ownerCookie, body: { plan: "growth", interval: "monthly" }, status: 409,
    });
    const cancellationBody = { reason: "Test Stripe period-end cancellation." };
    await request("/organization/billing/cancel", { useCookie: ownerCookie, body: cancellationBody, status: 502 });
    assert.equal((await billingState()).subscription_cancel_at, null);
    providerFailure = false;
    const ending = await request("/organization/billing/cancel", { useCookie: ownerCookie, body: cancellationBody });
    const providerDate = new Date(billingPeriodEnd * 1000).toISOString();
    assert.equal(ending.data.cancel_at, providerDate);
    await sendBillingEvent("evt_payment_after_cancel_scheduled", "invoice.paid", {
      id: "in_test_lifecycle", subscription: stripeSubscriptionId, amount_paid: 1200,
    });
    await sendBillingEvent("evt_checkout_after_cancel_scheduled", "checkout.session.completed", {
      payment_status: "paid", subscription: stripeSubscriptionId,
    });
    assert.equal((await billingState()).subscription_cancel_at, providerDate);
    assert.equal((await billingState()).subscription_renews_at, providerDate);
    await request("/organization/billing/resume", { useCookie: ownerCookie, body: {} });
    assert.equal((await billingState()).subscription_cancel_at, null);
    assert.deepEqual(providerChanges, ["true", "true", "false"]);
    await sendBillingEvent("evt_plan_changed_in_portal", "customer.subscription.updated", {
      id: stripeSubscriptionId, status: "active", cancel_at_period_end: false,
      items: { data: [{ price: { id: "price_growth_monthly" }, current_period_end: billingPeriodEnd }] },
    });
    assert.equal((await billingState()).subscription_plan, "growth");
    await sendBillingEvent("evt_plan_downgraded_in_portal", "customer.subscription.updated", {
      id: stripeSubscriptionId, status: "active", cancel_at_period_end: false,
      items: { data: [{ price: { id: "price_starter_monthly" }, current_period_end: billingPeriodEnd }] },
    });
    assert.equal((await billingState()).subscription_plan, "starter");
  } finally {
    subscriptionProvider.mock.restore();
    config.stripeSecretKey = stripeKey;
    Object.assign(config.stripePrices, stripePrices);
  }
  const { data: invite } = await request("/users", {
    body: {
      name: "Manager",
      email: "manager@example.test",
      role: "manager",
      branch_id: secondary.id,
    },
    status: 201,
  });
  const originalCode = new URL(invite.invitation).searchParams.get("invite");
  const inviteAudit = (await request("/workspace", { useCookie: ownerCookie })).data.users.find((member) => member.id === invite.id);
  assert.equal(inviteAudit.invitation_last_action, "Created");
  assert.equal(inviteAudit.invitation_last_status, "Generated");
  await database().member.update({
    where: { id: invite.id },
    data: { invitation_expires: new Date(Date.now() - 86_400_000) },
  });
  await request("/auth/google", {
    body: { accessToken: "manager", invitation: originalCode },
    useCookie: "",
    status: 403,
  });
  const { data: renewed } = await request(
    "/users/" + invite.id + "/invitation",
    { body: {} },
  );
  const renewedCode = new URL(renewed.invitation).searchParams.get("invite");
  await request("/users/" + invite.id, {
    method: "PATCH",
    body: { action: "cancel" },
  });
  await request("/auth/google", {
    body: { accessToken: "manager", invitation: renewedCode },
    useCookie: "",
    status: 403,
  });
  const { data: reissued } = await request(
    "/users/" + invite.id + "/invitation",
    { body: {} },
  );
  const code = new URL(reissued.invitation).searchParams.get("invite");
  await request("/auth/google", {
    body: { accessToken: "owner", invitation: code },
    useCookie: "",
    status: 403,
  });
  await request("/auth/google", {
    body: {
      accessToken: "other",
      invitation: code,
      organization: "Blocked",
      name: "Other",
    },
    useCookie: "",
    status: 403,
  });
  await request("/auth/google", {
    body: { accessToken: "manager", invitation: "wrong" },
    useCookie: "",
    status: 403,
  });
  const manager = await request("/auth/google", {
    body: { accessToken: "manager", invitation: code },
    useCookie: "",
  });
  cookie = manager.cookie;
  const acceptedAudit = (await request("/workspace", { useCookie: ownerCookie })).data.users.find((member) => member.id === invite.id);
  assert.equal(acceptedAudit.invitation_last_action, "Accepted");
  assert.equal(acceptedAudit.invitation_last_status, "Accepted");
  await request(`/employees/${worker.id}`, {
    method: "PATCH", useCookie: ownerCookie,
    body: {
      name: "Technician", branch_id: branch, status: "Active", email: "",
      phone: "+91 22 1234 5678 ext 324", designation: "Field technician",
      employee_code: "TECH-014", reporting_manager_id: first.user.id,
    },
  });
  const managerAssignedEmployee = (await request("/workspace", { useCookie: ownerCookie })).data.employees.find((row) => row.id === worker.id);
  assert.equal(managerAssignedEmployee.reporting_manager_id, first.user.id);
  assert.equal(managerAssignedEmployee.reporting_manager.name, "Ravi");
  const { data: managerWorkspace } = await request("/workspace");
  assert.equal(managerWorkspace.user.role, "manager");
  assert.deepEqual(
    managerWorkspace.branches.map((row) => row.id),
    [secondary.id],
  );
  assert.equal(managerWorkspace.visits.length, 0);
  assert.ok(managerWorkspace.customers.every((row) => row.branch_id === secondary.id));
  assert.ok(managerWorkspace.employees.every((row) => row.branch_id === secondary.id));
  assert.ok(managerWorkspace.locations.every((row) => managerWorkspace.customers.some((customer) => customer.id === row.customer_id)));
  await request("/locations", { body: { name: "Outside branch", customer_id: customer.id, address: "Test" }, status: 404 });
  await request("/visits", { body: scheduled, status: 404 });
  await request("/visits/" + visit, { status: 404 });
  await request("/organization", { method: "PATCH", body: { website: "javascript:alert(1)" }, useCookie: ownerCookie, status: 400 });
  await request("/organization", {
    method: "PATCH", useCookie: ownerCookie,
    body: {
      legal_name: "Field Services Ltd", support_email: "help@example.test", tax_id: "TEST-TAX-123",
      default_geofence_radius: 140, default_visit_duration: 75,
      early_checkin_minutes: 45, late_grace_minutes: 20,
      approval_policy: "Automatic approval", evidence_retention_days: 730,
      working_days: "Mon,Tue,Wed,Thu,Fri,Sat", working_hours_start: "08:30", working_hours_end: "17:30",
    },
  });
  const updatedSettings = await request("/workspace", { useCookie: ownerCookie });
  assert.equal(updatedSettings.data.defaults.early_checkin_minutes, 45);
  assert.equal(updatedSettings.data.defaults.late_grace_minutes, 20);
  assert.equal(updatedSettings.data.defaults.approval_policy, "Automatic approval");
  await request("/organization", { method: "PATCH", useCookie: ownerCookie, body: { approval_policy: "Manager review" } });
  assert.equal(updatedSettings.data.defaults.evidence_retention_days, 730);
  assert.deepEqual(updatedSettings.data.defaults.working_days, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
  assert.deepEqual(updatedSettings.data.defaults.working_hours, { start: "08:30", end: "17:30" });
  assert.deepEqual((await request("/organization/data-requests", { useCookie: ownerCookie })).data, []);
  await request("/organization/data-requests", { method: "POST", useCookie: ownerCookie,
    body: { kind: "deletion" }, status: 400 });
  const deletionRequest = await request("/organization/data-requests", { method: "POST", useCookie: ownerCookie,
    body: { kind: "deletion", reason: "Customer contract requires workspace closure review." }, status: 201 });
  assert.equal(deletionRequest.data.status, "Pending");
  await request("/organization/data-requests", { method: "POST", useCookie: ownerCookie,
    body: { kind: "deletion", reason: "Duplicate request" }, status: 409 });
  const dataRequestSnapshot = await request("/workspace", { useCookie: ownerCookie });
  assert.equal(dataRequestSnapshot.data.dataRequests[0].id, deletionRequest.data.id);
  const exportSnapshot = await request("/organization/export", { useCookie: ownerCookie });
  assert.ok(exportSnapshot.data.exported_at);
  assert.equal(exportSnapshot.data.workspace.user.organization, "Field Services");
  await request("/organization/data-requests/" + deletionRequest.data.id + "/cancel", { method: "PATCH", useCookie: ownerCookie, body: {}, status: 200 });
  assert.equal((await request("/organization/data-requests", { useCookie: ownerCookie })).data[0].status, "Cancelled");
  const scheduledDeletion = await request("/organization/data-requests", { method: "POST", useCookie: ownerCookie,
    body: { kind: "deletion", reason: "Second controlled deletion review." }, status: 201 });
  await request(`/organization/data-requests/${scheduledDeletion.data.id}/schedule`, { method: "POST", useCookie: ownerCookie, body: { confirmation: "Wrong name" }, status: 400 });
  const deletionSchedule = await request(`/organization/data-requests/${scheduledDeletion.data.id}/schedule`, { method: "POST", useCookie: ownerCookie, body: { confirmation: "Field Services" } });
  assert.ok(deletionSchedule.data.execute_after);
  assert.equal((await request("/organization/data-requests", { useCookie: ownerCookie })).data[0].status, "Scheduled");
  await request(`/organization/data-requests/${scheduledDeletion.data.id}/cancel`, { method: "PATCH", useCookie: ownerCookie, body: {} });
  await request("/organization/data-requests", { useCookie: cookie, status: 403 });
  const sundaySchedule = await request("/visits", {
    body: { ...scheduled, scheduled_at: "2027-02-14T04:30:00.000Z" },
    useCookie: ownerCookie, status: 201,
  });
  assert.match(sundaySchedule.data.warnings[0], /working days/);
  const lateSchedule = await request("/visits", {
    body: { ...scheduled, scheduled_at: "2027-02-12T11:30:00.000Z", duration: 420 },
    useCookie: ownerCookie, status: 201,
  });
  assert.match(lateSchedule.data.warnings[0], /working hours/);
  const movedWithWarning = await request("/visits/" + lateSchedule.data.ids[0], {
    method: "PATCH", useCookie: ownerCookie,
    body: { action: "reschedule", version: 1, reason: "After-hours appointment", scheduled_at: "2027-02-16T11:30:00.000Z" },
  });
  assert.match(movedWithWarning.data.warnings[0], /working hours/);
  const movedDetails = await request("/visits/" + movedWithWarning.data.id, { useCookie: ownerCookie });
  assert.match(movedDetails.data.activity[0].details, /Outside configured working hours/);
  const warningVisitIds = [...sundaySchedule.data.ids, ...lateSchedule.data.ids];
  for (const id of warningVisitIds)
    await request("/visits/" + id, {
      method: "PATCH", useCookie: ownerCookie,
      body: { action: "cancel", version: id === movedWithWarning.data.id ? 2 : 1, reason: "Warning-path test cleanup" },
    });
  await sql.exec("reset role");
  const warningIds = warningVisitIds.join(",");
  await sql.exec(`delete from fieldvisit.visit_notifications where org_id=${first.user.org_id} and visit_id in (${warningIds})`);
  await sql.exec(`delete from fieldvisit.activity where org_id=${first.user.org_id} and visit_id in (${warningIds})`);
  await sql.exec(`delete from fieldvisit.visits where org_id=${first.user.org_id} and id in (${warningIds})`);
  await sql.exec("set role fieldvisit_app");
  await request("/organization", {
    method: "PATCH", useCookie: ownerCookie,
    body: { late_grace_minutes: 1441 }, status: 400,
  });
  await database().organization.update({
    where: { id: first.user.org_id },
    data: { role_permissions: { manager: { sections: { visits: 2, notifications: 1 }, fields: { customerEmail: 2 } } } },
  });
  const managerBaseline = (await request("/workspace", { useCookie: ownerCookie })).data.accessPolicies.manager;
  assert.deepEqual(managerBaseline, ownerWorkspace.accessPolicies.manager);
  const restrictedManager = structuredClone(managerBaseline);
  restrictedManager.sections.reports = [];
  restrictedManager.sections.visits = ["view", "cancel"];
  restrictedManager.fields.customerEmail = ["view", "add"];
  restrictedManager.fields.customerPhone = [];
  const managerPolicy = { previous: managerBaseline, policy: restrictedManager };
  await request("/organization/permissions/manager", { method: "PATCH", body: managerPolicy, status: 403 });
  await request("/organization/permissions/manager", { method: "PATCH", body: managerPolicy, useCookie: ownerCookie });
  await request("/organization/permissions/manager", { method: "PATCH", body: managerPolicy, useCookie: ownerCookie, status: 409 });
  const inflatedViewer = structuredClone(ownerWorkspace.accessPolicies.viewer);
  inflatedViewer.sections.visits = ["view", "edit"];
  await request("/organization/permissions/viewer", {
    method: "PATCH", useCookie: ownerCookie, status: 400,
    body: { previous: ownerWorkspace.accessPolicies.viewer, policy: inflatedViewer },
  });
  const missingImportPrerequisite = { ...restrictedManager, sections: { ...restrictedManager.sections, customers: ["view", "import"] } };
  await request("/organization/permissions/manager", {
    method: "PATCH", useCookie: ownerCookie, status: 400,
    body: { previous: restrictedManager, policy: missingImportPrerequisite },
  });
  await request("/reports/visits", { status: 403 });
  await request("/visits", { body: scheduled, status: 403 });
  await request("/visits/" + visit, { method: "PATCH", body: { action: "edit-reference", version: 1 }, status: 403 });
  await request("/visits/" + visit, { method: "PATCH", body: { action: "review", version: 1 }, status: 403 });
  await request("/visits/" + visit, { method: "PATCH", body: { action: "cancel", version: 1, reason: "Cross-branch test" }, status: 404 });
  const addedWithEmail = (await request("/customers", {
    body: { name: "New customer with email", branch_id: secondary.id, email: "new@example.test" }, status: 201,
  })).data;
  const restrictedCustomer = (await request("/customers", {
    body: { name: "Secondary customer", branch_id: secondary.id, email: "retained@example.test", phone: "+91 98765 43210" },
    useCookie: ownerCookie, status: 201,
  })).data;
  const restrictedWorkspace = (await request("/workspace")).data;
  const visibleCustomer = restrictedWorkspace.customers.find((row) => row.id === restrictedCustomer.id);
  assert.deepEqual(restrictedWorkspace.user.permissions.sections.visits, ["view", "cancel"]);
  assert.equal(restrictedWorkspace.customers.find((row) => row.id === addedWithEmail.id).email, "new@example.test");
  assert.equal(restrictedWorkspace.companyProfile.legal_name, "Field Services Ltd");
  assert.equal(restrictedWorkspace.companyProfile.tax_id, "");
  assert.equal(restrictedWorkspace.accessPolicies, undefined);
  assert.equal(visibleCustomer.email, "retained@example.test");
  assert.equal(visibleCustomer.phone, "");
  const customerPatch = { name: "Updated secondary customer", branch_id: secondary.id };
  await request("/customers/" + restrictedCustomer.id, {
    method: "PATCH", body: { ...customerPatch, email: "changed@example.test" }, status: 403,
  });
  await request("/customers/import", {
    body: { branch_id: secondary.id, csv: "name,phone\nRestricted import,+91 91234 56789", confirm: true }, status: 403,
  });
  await request("/customers/" + restrictedCustomer.id, { method: "PATCH", body: customerPatch });
  const afterCustomerPatch = (await request("/workspace", { useCookie: ownerCookie })).data;
  const persistedCustomer = afterCustomerPatch.customers.find((row) => row.id === restrictedCustomer.id);
  assert.equal(persistedCustomer.email, "retained@example.test");
  assert.equal(persistedCustomer.phone, "+91 98765 43210");
  assert.equal(afterCustomerPatch.companyProfile.tax_id, "TEST-TAX-123");
  const defaultWorkflow = (await request("/workflows", {
    body: { name: "Workspace default timing" }, useCookie: ownerCookie, status: 201,
  })).data;
  const defaultLocation = (await request("/locations", {
    body: { name: "Workspace default radius", address: "Secondary branch", customer_id: restrictedCustomer.id },
    useCookie: ownerCookie, status: 201,
  })).data;
  const defaultsWorkspace = (await request("/workspace", { useCookie: ownerCookie })).data;
  assert.equal(defaultsWorkspace.workflows.find((row) => row.id === defaultWorkflow.id).duration, 75);
  assert.equal(defaultsWorkspace.locations.find((row) => row.id === defaultLocation.id).radius, 140);
  await request("/employees", {
    body: { name: "Blocked", branch_id: secondary.id },
    status: 403,
  });
  await request("/auth/google", {
    body: { accessToken: "manager", invitation: code },
    useCookie: "",
    status: 403,
  });
  await request("/users/" + invite.id, {
    method: "PATCH",
    body: { action: "disable" },
    status: 403,
  });
  await request("/users/" + first.user.id, {
    method: "PATCH",
    body: { action: "disable" },
    useCookie: ownerCookie,
    status: 404,
  });
  await request("/users/" + invite.id, {
    method: "PATCH",
    body: { action: "edit", role: "viewer", branch_id: branch },
    useCookie: ownerCookie,
  });
  assert.equal((await request("/workspace")).data.user.role, "viewer");
  assert.equal((await request("/workspace")).data.visits.length, 2);
  await request("/users/" + invite.id, {
    method: "PATCH",
    body: { action: "disable" },
    useCookie: ownerCookie,
  });
  await request("/workspace", { status: 401 });
  await request("/auth/google", {
    body: { accessToken: "manager" },
    useCookie: "",
    status: 403,
  });
  await request("/users/" + invite.id, {
    method: "PATCH",
    body: { action: "enable" },
    useCookie: ownerCookie,
  });
  await request("/workspace", { status: 401 });
  cookie = (
    await request("/auth/google", {
      body: { accessToken: "manager" },
      useCookie: "",
    })
  ).cookie;
  await request("/auth/profile", {
    method: "PATCH",
    body: { name: "Updated Manager" },
  });
  assert.equal((await request("/session")).data.user.name, "Updated Manager");
  const managerSecondSession = await request("/auth/google", {
    body: { accessToken: "manager" },
    useCookie: "",
  });
  await request("/auth/logout-everywhere", { body: {} });
  await request("/workspace", { status: 401 });
  await request("/workspace", {
    useCookie: managerSecondSession.cookie,
    status: 401,
  });
  const second = await request("/auth/google", {
    body: {
      accessToken: "other",
      name: "Other",
      organization: "Other workspace",
    },
    useCookie: "",
  });
  cookie = second.cookie;
  await request("/visits/" + visit, { status: 404 });
  const { data: otherWorkspace } = await request("/workspace");
  assert.ok(otherWorkspace.branches.every((row) => row.org_id === otherWorkspace.user.org_id));
  assert.deepEqual(otherWorkspace.customers, []);
  assert.deepEqual(otherWorkspace.locations, []);
  assert.deepEqual(otherWorkspace.employees, []);
  assert.deepEqual(otherWorkspace.workflows, []);
  const otherBranch = otherWorkspace.branches[0].id;
  await request("/customers", { body: { name: "Foreign branch", branch_id: branch }, status: 404 });
  await request("/locations", { body: { name: "Foreign customer", customer_id: customer.id, address: "Test" }, status: 404 });
  const { data: otherCustomer } = await request("/customers", {
    body: { name: "Other customer", branch_id: otherBranch, org_id: first.user.org_id }, status: 201,
  });
  const { data: otherLocation } = await request("/locations", {
    body: { name: "Other site", customer_id: otherCustomer.id, address: "Test" }, status: 201,
  });
  const { data: otherEmployee } = await request("/employees", {
    body: { name: "Other employee", branch_id: otherBranch }, status: 201,
  });
  const { data: otherType } = await request("/workflows", { body: { name: "Other visit type" }, status: 201 });
  const { data: originalWorkspace } = await request("/workspace", { useCookie: ownerCookie });
  assert.ok(["branches", "customers", "locations", "employees", "workflows"].every((kind) =>
    originalWorkspace[kind].every((row) => row.org_id === originalWorkspace.user.org_id)));
  for (const body of [
    { ...scheduled, location_id: otherLocation.id },
    { ...scheduled, employee_id: otherEmployee.id },
    { ...scheduled, workflow_id: otherType.id },
  ]) await request("/visits", { body, useCookie: ownerCookie, status: 404 });
  const { data: mismatchedCustomer } = await request("/visits", {
    body: { ...scheduled, customer_id: otherCustomer.id }, useCookie: ownerCookie, status: 400,
  });
  assert.ok(mismatchedCustomer.fields.customer_id);
  await request("/auth/logout", { body: {} });
  await request("/workspace", { status: 401 });
  cookie = ownerCookie;
  await transaction((db) => db.visit.update({
    where: { id: series.ids[1] }, data: { scheduled_at: new Date(Date.now() + 86_400_000) },
  }), first.user.org_id);
  await request("/visits/" + series.ids[1], {
    method: "PATCH",
    body: { action: "mark-missed", version: 1, reason: "Employee did not arrive" },
    status: 409,
  });
  await transaction((db) => db.visit.update({
    where: { id: series.ids[1] }, data: { scheduled_at: new Date(Date.now() - 86_400_000) },
  }), first.user.org_id);
  await request("/visits/" + series.ids[1], {
    method: "PATCH",
    body: { action: "mark-missed", version: 1, reason: "Employee did not arrive" },
  });
  const { data: replacement } = await request("/visits/" + series.ids[1], {
    method: "PATCH",
    body: {
      action: "reschedule",
      version: 2,
      reason: "Rebook missed visit",
      scheduled_at: "2027-02-20T04:30:00.000Z",
    },
  });
  const { data: finalWorkspace } = await request("/workspace");
  assert.equal(
    finalWorkspace.visits.find((row) => row.id === series.ids[1]).status,
    "Missed",
  );
  assert.equal(
    finalWorkspace.visits.find((row) => row.id === replacement.id)
      .previous_visit_id,
    series.ids[1],
  );
  const outsideTenant = await database().visit.count();
  assert.equal(outsideTenant, 0);
  assert.equal((await request("/workspace")).data.visits.length, 3);
  await request("/platform/organizations", { status: 403 });
  await request("/auth/email", {
    body: {
      accessToken: "unverified",
      name: "Unverified",
      organization: "Blocked",
    },
    useCookie: "",
    status: 401,
  });
  await request("/auth/google", {
    body: { accessToken: "platform" },
    useCookie: "",
    status: 401,
  });
  const passwordLogin = await request("/auth/email", {
    body: { accessToken: "platform" },
    useCookie: "",
  });
  cookie = passwordLogin.cookie;
  assert.equal((await request("/session")).data.user.platform_admin, true);
  assert.ok((await request("/platform/organizations")).data.length >= 3);
  const platformMetrics = await request("/platform/metrics");
  assert.ok(platformMetrics.data.organizations.total >= 3);
  assert.ok(platformMetrics.data.active_employees >= 1);
  assert.ok(Number.isInteger(platformMetrics.data.completion_rate));
  const platformWorkspace = await request(
    "/platform/organizations/" + first.user.org_id,
  );
  assert.equal(platformWorkspace.data.usage.visits, 3);
  assert.equal(platformWorkspace.data.recent_visits.length, 3);
  assert.ok(
    platformWorkspace.data.members.some(
      (member) => member.email === "owner@example.test",
    ),
  );
  assert.equal(platformWorkspace.data.workspace.subscription_plan, "starter");
  await request(`/platform/organizations/${first.user.org_id}/subscription`, {
    method: "PATCH", body: { plan: "growth", status: "active" },
  });
  const upgradedWorkspace = await request(`/platform/organizations/${first.user.org_id}`);
  assert.equal(upgradedWorkspace.data.workspace.subscription_plan, "growth");
  await request(`/platform/organizations/${first.user.org_id}/subscription`, {
    method: "PATCH", body: { plan: "growth", status: "suspended" },
  });
  await request("/employees", {
    body: { name: "Blocked while suspended", branch_id: branch }, useCookie: ownerCookie, status: 402,
  });
  await request(`/platform/organizations/${first.user.org_id}/subscription`, {
    method: "PATCH", body: { plan: "growth", status: "active" },
  });
  await request("/visits/" + visit, { status: 404 });
  cookie = ownerCookie;
  const fieldProfile = {
    name: "Field Employee",
    email: identities.field[1],
    branch_id: branch,
  };
  const { data: fieldEmployee } = await request("/employees", {
    body: { ...fieldProfile, invite: true },
    status: 201,
  });
  const fieldInviteBody = { role: "technician", employee_id: fieldEmployee.id };
  await request("/employees", {
    body: { ...fieldProfile, name: "Duplicate email employee", invite: true },
    status: 409,
  });
  await request("/employees", {
    body: { ...fieldProfile, name: "Missing email employee", email: "", invite: true },
    status: 400,
  });
  const { data: fieldWorkspace } = await request("/workspace");
  assert.ok(!fieldWorkspace.employees.some((employee) =>
    ["Duplicate email employee", "Missing email employee"].includes(employee.name),
  ));
  const fieldInvite = fieldWorkspace.users.find(
    (account) => account.employee_id === fieldEmployee.id,
  );
  assert.equal(fieldInvite.status, "Invited");
  await request("/users", { body: fieldInviteBody, status: 409 });
  await request("/assignments", { status: 403 });
  const { data: renewedFieldInvite } = await request(
    "/users/" + fieldInvite.id + "/invitation",
    { body: {} },
  );
  await request("/auth/email", {
    body: {
      accessToken: "field",
      invitation: new URL(fieldEmployee.invitation).searchParams.get("invite"),
    },
    useCookie: "",
    status: 403,
  });
  const fieldLogin = await request("/auth/email", {
    body: {
      accessToken: "field",
      invitation: new URL(renewedFieldInvite.invitation).searchParams.get("invite"),
    },
    useCookie: "",
  });
  cookie = fieldLogin.cookie;
  assert.equal((await request("/session")).data.user.role, "technician");
  assert.deepEqual((await request("/assignments")).data, []);
  const { data: fieldVisit } = await request("/visits", {
    body: {
      ...scheduled,
      employee_id: fieldEmployee.id,
      instructions: "Use the side entrance",
    },
    status: 201,
    useCookie: ownerCookie,
  });
  const { data: assignments } = await request("/assignments");
  const technicianBaseline = ownerWorkspace.accessPolicies.technician;
  const technicianView = structuredClone(technicianBaseline);
  technicianView.sections.assignments = ["view"];
  technicianView.fields.sitePhone = [];
  technicianView.fields.dispatchContact = [];
  const editTechnicians = (previous, policy) => request("/organization/permissions/technician", {
    method: "PATCH", useCookie: ownerCookie, body: { previous, policy },
  });
  await editTechnicians(technicianBaseline, technicianView);
  const [viewOnlyAssignment] = (await request("/assignments")).data;
  assert.equal(viewOnlyAssignment.site.site_contact_phone, "");
  assert.equal(viewOnlyAssignment.dispatch.dispatch_contact_name, "");
  await request("/assignments/" + fieldVisit.ids[0], { method: "PATCH", body: { action: "check-in", version: 1 }, status: 403 });
  await editTechnicians(technicianView, technicianBaseline);
  const { data: pagedAssignments } = await request("/assignments?page=200&page_size=1");
  assert.equal(pagedAssignments.page, 1);
  assert.equal(pagedAssignments.total, 1);
  assert.deepEqual(pagedAssignments.items.map((item) => item.id), fieldVisit.ids);
  const { data: filteredAssignments } = await request("/assignments?date=2027-02-12");
  assert.deepEqual(filteredAssignments.items.map((item) => item.id), fieldVisit.ids);
  const rescheduleRequest = await request("/assignments/" + fieldVisit.ids[0] + "/reschedule-requests", {
    method: "POST", useCookie: fieldLogin.cookie,
    body: { scheduled_at: "2027-02-13T02:30:00.000Z", reason: "Customer asked for a weekend appointment." }, status: 201,
  });
  assert.equal(rescheduleRequest.data.status, "Pending");
  assert.equal((await request("/workspace", { useCookie: ownerCookie })).data.rescheduleRequests[0].id, rescheduleRequest.data.id);
  const decisions = await Promise.all([1, 2].map(() => fetch(base + "/api/reschedule-requests/" + rescheduleRequest.data.id, {
    method: "PATCH",
    headers: { cookie: ownerCookie, origin: process.env.APP_ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "approve", reason: "Customer time confirmed." }),
  })));
  assert.deepEqual(decisions.map((response) => response.status).sort(), [200, 409]);
  const approved = await decisions.find((response) => response.ok).json();
  assert.match(approved.warnings[0], /working hours/);
  assert.equal((await request("/workspace", { useCookie: ownerCookie })).data.visits.find((row) => row.id === fieldVisit.ids[0]).scheduled_at, "2027-02-13T02:30:00.000Z");
  const approvals = (await request("/visits/" + fieldVisit.ids[0], { useCookie: ownerCookie })).data.activity.filter((item) => item.action === "Reschedule approved");
  assert.equal(approvals.length, 1);
  assert.match(approvals[0].details, /working hours/);
  const { data: search } = await request("/visits?search=factory&page_size=1", { useCookie: ownerCookie });
  assert.equal(search.total, 4);
  assert.equal(search.items.length, 1);
  const { data: next } = await request("/visits?search=factory&page_size=1&page=2", { useCookie: ownerCookie });
  assert.notEqual(search.items[0].id, next.items[0].id);
  const multiVisit = await request("/visits", { useCookie: ownerCookie, body: {
    ...scheduled, employee_id: fieldEmployee.id, additional_employee_ids: [worker.id], scheduled_at: "2027-02-26T04:30:00.000Z",
  }, status: 201 });
  const multiRecord = (await request("/workspace", { useCookie: ownerCookie })).data.visits.find((row) => row.id === multiVisit.data.ids[0]);
  assert.deepEqual(multiRecord.additional_employees.map((employee) => employee.id), [worker.id]);
  await request("/visits", {
    useCookie: ownerCookie, status: 409,
    body: { ...scheduled, employee_id: worker.id, scheduled_at: "2027-02-26T04:30:00.000Z" },
  });
  assert.ok((await request("/assignments")).data.some((item) => item.id === multiVisit.data.ids[0]));
  const bulkVisit = await request("/visits", { useCookie: ownerCookie, body: { ...scheduled, scheduled_at: "2027-02-25T04:30:00.000Z" }, status: 201 });
  const bulkAssignment = await request("/visits/bulk-assign", {
    method: "POST", useCookie: ownerCookie, body: { visit_ids: bulkVisit.data.ids, employee_id: fieldEmployee.id, reason: "Route coverage changed." },
  });
  assert.equal(bulkAssignment.data.count, 1);
  const bulkWorkspace = (await request("/workspace", { useCookie: ownerCookie })).data;
  assert.equal(bulkWorkspace.visits.find((row) => row.id === bulkVisit.data.ids[0]).employee_id, fieldEmployee.id);
  assert.ok((await request("/visits/" + bulkVisit.data.ids[0], { useCookie: ownerCookie })).data.activity.some((item) => item.action === "Visit bulk reassigned"));
  await request("/visits?date=2027-02-30", { useCookie: ownerCookie, status: 400 });
  await request("/visits?page_size=101", { useCookie: ownerCookie, status: 400 });
  const { data: invalidCoordinates } = await request("/locations", {
    body: { customer_id: customer.id, name: "Invalid", address: "Mumbai", latitude: 19.076 },
    useCookie: ownerCookie, status: 400,
  });
  assert.ok(invalidCoordinates.fields.longitude);
  const csv = 'name,phone,location,address\n"Acme, Inc.",+91 22 1234 5678,Warehouse,"12 Main Road, Pune"';
  const importBody = { branch_id: branch, csv };
  const { data: preview } = await request("/customers/import", { body: importBody, useCookie: ownerCookie });
  assert.deepEqual(preview.rows[0].errors, []);
  assert.equal(preview.imported, 0);
  const { data: imported } = await request("/customers/import", { body: { ...importBody, confirm: true }, useCookie: ownerCookie, status: 201 });
  assert.equal(imported.imported, 1);
  const { data: duplicateImport } = await request("/customers/import", { body: { ...importBody, confirm: true }, useCookie: ownerCookie });
  assert.equal(duplicateImport.imported, 0);
  assert.equal(duplicateImport.rows[0].errors.length, 1);
  assert.equal(preview.status, "Preview");
  assert.equal(imported.status, "Completed");
  assert.equal(duplicateImport.status, "Failed");
  const importHistory = (await request("/customers/imports", { useCookie: ownerCookie })).data;
  assert.ok(importHistory.some((item) => item.id === imported.import_id && item.status === "Completed" && item.imported === 1));
  assert.ok(importHistory.some((item) => item.id === duplicateImport.import_id && item.status === "Failed" && item.failed === 1));
  const codedCustomers = "name,customer_code,category,location,address,operating_hours\nAcme,ACME-W,Industrial,West site,West Road,Mon–Fri\nAcme,ACME-E,Industrial,East site,East Road,By appointment";
  const { data: codedImport } = await request("/customers/import", {
    body: { branch_id: branch, csv: codedCustomers, confirm: true }, useCookie: ownerCookie, status: 201,
  });
  assert.equal(codedImport.imported, 2);
  const { data: codedWorkspace } = await request("/workspace", { useCookie: ownerCookie });
  const east = codedWorkspace.customers.find((row) => row.customer_code === "ACME-E");
  assert.equal(east.category, "Industrial");
  assert.equal(codedWorkspace.locations.find((row) => row.customer_id === east.id).operating_hours, "By appointment");
  assert.deepEqual(assignments.map((assignment) => assignment.id), fieldVisit.ids);
  assert.equal(assignments[0].instructions, "Use the side entrance");
  assert.equal(assignments[0].checklist, "New checklist");
  assert.equal(assignments[0].site.site_contact_name, "Site supervisor");
  assert.equal(assignments[0].site.site_contact_phone, "+91 98765 43210");
  assert.equal(assignments[0].site.operating_hours, "Mon–Fri 09:00–17:00");
  assert.equal(assignments[0].dispatch.dispatch_contact_name, "Dispatch desk");
  assert.match(assignments[0].site.arrival_instructions, /Gate 2/);
  assert.equal(assignments[0].work_order_reference, "WO-2026-0142");
  const { data: referenceSearch } = await request("/visits?search=wo-2026-0142", { useCookie: ownerCookie });
  assert.ok(referenceSearch.items.some((item) => item.id === fieldVisit.ids[0]));
  assert.ok((await request("/visits?search=cust-factory", { useCookie: ownerCookie })).data.items.some((item) => item.id === fieldVisit.ids[0]));
  await request("/workspace", { status: 403 });
  await request("/visits/" + visit, { status: 403 });
  await request("/visits", { body: scheduled, status: 403 });
  const executionPath = "/assignments/" + fieldVisit.ids[0];
  const gps = (latitude = 19.076) => ({ latitude, longitude: 72.8777, accuracy: 12, captured_at: Date.now() });
  await request("/assignments/" + visit, {
    method: "PATCH", body: { action: "check-in", version: 1, position: gps() }, status: 404,
  });
  await request(executionPath, {
    method: "PATCH", body: { action: "check-in", version: 2, position: gps(19.09) }, status: 422,
  });
  await request(executionPath, {
    method: "PATCH", body: { action: "check-in", version: 2, position: gps() },
  });
  const arrival = (await request("/assignments")).data.find((row) => row.id === fieldVisit.ids[0]);
  const checkIn = arrival.execution.check_in;
  const arrivalOffset = (Date.parse(checkIn.recorded_at) - Date.parse(arrival.scheduled_at)) / 60_000;
  const arrivalTiming = arrivalOffset < -45 ? "Early arrival" : arrivalOffset > 20 ? "Late arrival" : undefined;
  assert.equal(checkIn.arrival_timing, arrivalTiming);
  assert.equal(checkIn.result, "Verified");
  const checkInDetails = (await request("/visits/" + arrival.id, { useCookie: ownerCookie })).data;
  assert.equal(checkInDetails.activity.find((event) => event.action === "Checked in").details,
    arrivalTiming ? "Verified. " + arrivalTiming : "Verified");
  await request(executionPath, {
    method: "PATCH", body: { action: "save", version: 2, completed_items: [] }, status: 409,
  });
  await request(executionPath, {
    method: "PATCH", body: { action: "save", version: 3, completed_items: [0], notes: "Filter inspected" },
  });
  assert.equal((await request("/assignments")).data[0].execution.notes, "Filter inspected");
  await request(executionPath, {
    method: "PATCH", body: { action: "check-out", version: 4, position: gps(19.09), reason: "Checked out at the site gate" },
  });
  const report = { action: "submit", outcome: "Successfully completed", notes: "Filter inspected", customer_name: "Site supervisor" };
  await request(executionPath, {
    method: "PATCH", body: { ...report, version: 5, completed_items: [] }, status: 400,
  });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEOcAAAAASUVORK5CYII=", "base64");
  const upload = (body, source = "camera") => fetch(base + "/api" + executionPath + "/photos?source=" + source, {
    method: "POST", headers: { cookie, "Content-Type": "image/png" }, body,
  });
  const { data: missingSignature } = await request(executionPath, {
    method: "PATCH", body: { ...report, version: 5, completed_items: [0] }, status: 400,
  });
  assert.ok(missingSignature.fields.signature_id);
  const signatureUpload = await upload(png, "signature");
  assert.equal(signatureUpload.status, 201);
  const signature = await signatureUpload.json();
  report.signature_id = signature.id;
  const { data: missingPhoto } = await request(executionPath, {
    method: "PATCH", body: { ...report, version: 5, completed_items: [0] }, status: 400,
  });
  assert.ok(missingPhoto.fields.photos);
  assert.equal((await upload(Buffer.from("not a photo"))).status, 415);
  const uploaded = await upload(png);
  assert.equal(uploaded.status, 201);
  const photo = await uploaded.json();
  assert.equal(photo.source, "camera");
  const noPhotoDeletion = { ...technicianBaseline, sections: { ...technicianBaseline.sections, assignments: ["view", "edit"] } };
  await editTechnicians(technicianBaseline, noPhotoDeletion);
  await request(executionPath + "/photos/" + photo.id, { method: "DELETE", body: {}, status: 403 });
  assert.equal((await upload(png)).status, 201);
  await editTechnicians(noPhotoDeletion, technicianBaseline);
  await request(executionPath + "/photos/" + signature.id, { method: "DELETE", body: {}, status: 404 });
  const disposable = (await request("/assignments")).data[0].photos.find((entry) => entry.source === "camera" && entry.id !== photo.id);
  await request(executionPath + "/photos/" + disposable.id, { method: "DELETE", body: {} });
  const photoPath = "/visits/" + fieldVisit.ids[0] + "/photos/" + photo.id;
  const privatePhoto = await fetch(base + "/api" + photoPath);
  assert.equal(privatePhoto.status, 401);
  const ownerPhoto = await fetch(base + "/api" + photoPath, { headers: { cookie: ownerCookie } });
  assert.equal(ownerPhoto.status, 200);
  assert.deepEqual(Buffer.from(await ownerPhoto.arrayBuffer()), png);
  const firstSubmission = { ...report, version: 5, completed_items: [0], request_id: "55555555-5555-4555-8555-555555555555" };
  await request(executionPath, { method: "PATCH", body: firstSubmission });
  await request(executionPath, { method: "PATCH", body: firstSubmission });
  const reviewVisit = (version, review, reason) => request("/visits/" + fieldVisit.ids[0], {
    method: "PATCH", body: { action: "review", version, review, reason }, useCookie: ownerCookie,
  });
  await reviewVisit(6, "Correction requested", "Add the filter type to the work notes");
  assert.equal((await request("/assignments")).data[0].execution.review_note, "Add the filter type to the work notes");
  await request(executionPath, {
    method: "PATCH", body: { ...report, notes: "Paper filter inspected", version: 7, completed_items: [0] },
  });
  await reviewVisit(8, "Approved");
  await request(executionPath, {
    method: "PATCH", body: { ...report, version: 9, completed_items: [0] }, status: 409,
  });
  const reportLogin = await request("/auth/google", { body: { accessToken: "manager" }, useCookie: "" });
  const reportCookie = reportLogin.cookie;
  const viewerBaseline = ownerWorkspace.accessPolicies.viewer;
  const reportOnly = structuredClone(viewerBaseline);
  reportOnly.sections.visits = [];
  reportOnly.sections.customers = [];
  reportOnly.sections.notifications = ["view"];
  reportOnly.fields.visitGps = [];
  reportOnly.fields.visitPhotos = [];
  reportOnly.fields.visitSignatures = [];
  const editReportingRole = (previous, policy) => request("/organization/permissions/viewer", {
    method: "PATCH", useCookie: ownerCookie, body: { previous, policy },
  });
  await editReportingRole(viewerBaseline, reportOnly);
  await request("/notifications", { useCookie: reportCookie });
  await request("/notifications/read", { method: "PATCH", body: { through: 1 }, useCookie: reportCookie, status: 403 });
  const reportWorkspace = (await request("/workspace", { useCookie: reportCookie })).data;
  assert.deepEqual(reportWorkspace.visits, []);
  assert.deepEqual(reportWorkspace.customers, []);
  await request("/visits/" + fieldVisit.ids[0], { useCookie: reportCookie, status: 403 });
  const reportRows = (await request("/reports/visits", { useCookie: reportCookie })).data;
  assert.ok(reportRows.some((row) => row.id === fieldVisit.ids[0]));
  assert.ok(reportRows.every((row) => !("site" in row) && !("execution" in row) && row.customer_category === ""));
  assert.ok(reportRows.every((row) => row.latitude === null && row.longitude === null));
  const limitedEvidence = { ...reportOnly, sections: { ...reportOnly.sections, visits: ["view"] } };
  await editReportingRole(reportOnly, limitedEvidence);
  const limitedRecord = (await request("/visits/" + fieldVisit.ids[0], { useCookie: reportCookie })).data;
  assert.equal(limitedRecord.execution.check_in, undefined);
  assert.equal(limitedRecord.execution.check_out, undefined);
  assert.equal(limitedRecord.execution.acknowledgement.signature_id, undefined);
  assert.equal(limitedRecord.execution.submissions[0].photo_ids, undefined);
  assert.deepEqual(limitedRecord.photos, []);
  assert.ok(!limitedRecord.activity.some((event) => ["Checked in", "Checked out", "Visit photo added", "Customer signature captured"].includes(event.action)));
  await request(photoPath, { useCookie: reportCookie, status: 403 });
  await request("/visits/" + fieldVisit.ids[0] + "/photos/" + signature.id, { useCookie: reportCookie, status: 403 });
  await editReportingRole(limitedEvidence, viewerBaseline);
  const platformVisitPath = `/platform/organizations/${first.user.org_id}/visits/${fieldVisit.ids[0]}`;
  await request(platformVisitPath, { useCookie: ownerCookie, status: 403 });
  const { data: ownerAudit } = await request(platformVisitPath, { useCookie: passwordLogin.cookie });
  assert.equal(ownerAudit.execution.check_in.result, "Verified");
  assert.equal(ownerAudit.execution.check_out.result, "Outside geofence");
  assert.equal(ownerAudit.execution.acknowledgement.name, "Site supervisor");
  assert.equal(ownerAudit.execution.acknowledgement.signature_id, signature.id);
  assert.equal(ownerAudit.execution.submissions[0].notes, "Filter inspected");
  assert.equal(ownerAudit.execution.submissions[1].notes, "Paper filter inspected");
  const { data: inbox } = await request("/notifications");
  assert.ok(inbox.items.some((notice) => notice.message.includes("assigned")));
  assert.ok(inbox.items.some((notice) => notice.message.includes("Approved")));
  await request("/notifications/read", { method: "PATCH", body: { through: inbox.items[0].id } });
  assert.equal((await request("/notifications")).data.unread, 0);
  assert.ok((await request("/notifications", { useCookie: ownerCookie })).data.items.some((notice) => notice.message.includes("ready for review")));
  assert.equal((await request("/notifications", { useCookie: passwordLogin.cookie })).data.total, 0);
  assert.deepEqual(ownerAudit.execution.submissions[0].photo_ids, [photo.id]);
  await request(executionPath + "/photos/" + photo.id, { method: "DELETE", body: {}, status: 409 });
  assert.deepEqual(ownerAudit.activity.slice(0, 3).map((row) => row.action), ["Approved", "Correction submitted", "Correction requested"]);
  await request("/employees/" + fieldEmployee.id, {
    body: { ...fieldProfile, status: "Inactive" },
    method: "PATCH",
    useCookie: ownerCookie,
  });
  await request("/assignments", { status: 403 });
  await request("/auth/email", {
    body: { accessToken: "field" },
    useCookie: "",
    status: 403,
  });
  await request("/users/" + fieldInvite.id, {
    body: { action: "disable" },
    method: "PATCH",
    useCookie: ownerCookie,
  });
  await request("/assignments", { status: 401 });
  cookie = ownerCookie;
  const { data: self } = await request("/employees", {
    body: { name: "Owner in the field", branch_id: branch, self: true }, status: 201,
  });
  assert.equal((await request("/session")).data.user.employee_id, self.id);
  await request("/employees", {
    body: { name: "Duplicate owner", branch_id: branch, self: true }, status: 409,
  });
  const template = {
    name: "Pump service", default_priority: "High", default_instructions: "Bring a calibrated pressure gauge.",
    checklist_items: [
      { label: "Inspect valve", kind: "check", required: true, evidence: "photo" },
      { label: "Leak detected?", kind: "yes_no", required: true },
      { label: "Pressure reading", kind: "number", required: true, unit: "bar", min: 2, max: 5 },
      { label: "Additional observations", kind: "text", required: false },
      { label: "Describe the leak", kind: "text", required: true, when: { item: 1, answer: true } },
      { label: "Service report", kind: "text", required: false, evidence: "attachment" },
    ],
  };
  const { data: reversedRange } = await request("/workflows", {
    body: { ...template, checklist_items: [{ ...template.checklist_items[2], min: 6 }] }, status: 400,
  });
  assert.ok(reversedRange.fields.checklist_max_0);
  const { data: pump } = await request("/workflows", { body: template, status: 201 });
  const { data: advancedWorkflow } = await request("/workflows", {
    body: { name: "Advanced inspection", checklist_items: [
      { label: "Condition", kind: "select", required: true, options: ["Good", "Needs attention"] },
      { label: "Observed issues", kind: "multi_select", required: false, options: ["Noise", "Leak", "None"], when: { item: 0, answer: "Needs attention" } },
      { label: "Inspection date", kind: "date", required: true, when: { item: 1, answer: "Leak" } },
    ] }, status: 201,
  });
  const advancedItems = (await request("/workspace")).data.workflows.find((row) => row.id === advancedWorkflow.id).checklist_items;
  assert.deepEqual(advancedItems[1].options, ["Noise", "Leak", "None"]);
  assert.deepEqual(advancedItems[1].when, { item: 0, answer: "Needs attention" });
  assert.deepEqual(advancedItems[2].when, { item: 1, answer: "Leak" });
  const invalidOptions = await request("/workflows", {
    body: { name: "Invalid selection", checklist_items: [{ label: "Condition", kind: "select", required: true, options: ["Good", "good"] }] }, status: 400,
  });
  assert.ok(invalidOptions.data.fields.checklist_options_0);
  const { data: soloVisit } = await request("/visits", {
    body: { ...scheduled, employee_id: self.id, workflow_id: pump.id }, status: 201,
  });
  await request("/workflows/" + pump.id, { method: "PATCH", body: { ...template, checklist_items: [] } });
  const [solo] = (await request("/assignments")).data;
  assert.equal(solo.checklist_items[2].unit, "bar");
  assert.equal(solo.priority, "High");
  assert.equal(solo.instructions, "Bring a calibrated pressure gauge.");
  assert.deepEqual((await request("/assignments")).data.map((row) => row.id), soloVisit.ids);
  await request("/visits/" + soloVisit.ids[0], {
    method: "PATCH", body: { action: "edit-reference", version: 1, work_order_reference: "SR-209" },
  });
  assert.equal((await request("/assignments")).data[0].work_order_reference, "SR-209");
  await request("/assignments/" + soloVisit.ids[0], {
    method: "PATCH", body: { action: "check-in", version: 2, position: gps() },
  });
  const { data: offlineVisit } = await request("/visits", {
    body: { ...scheduled, employee_id: self.id, workflow_id: pump.id, scheduled_at: "2027-03-01T04:30:00.000Z" }, status: 201,
  });
  const offlineGps = { ...gps(), captured_at: Date.now() - 3 * 60 * 1000 };
  const offlineCheckIn = await request("/assignments/" + offlineVisit.ids[0], {
    method: "PATCH", body: { action: "check-in", version: 1, position: offlineGps, offline_captured: true },
  });
  assert.equal(offlineCheckIn.data.version, 2);
  const offlineAssignment = (await request("/assignments")).data.find((row) => row.id === offlineVisit.ids[0]);
  assert.equal(offlineAssignment.execution.check_in.result, "Captured offline");
  assert.equal(offlineAssignment.execution.check_in.arrival_timing, undefined);
  assert.equal(offlineAssignment.verification, "Captured offline");
  const soloAction = (body, status = 200) => request("/assignments/" + soloVisit.ids[0], { method: "PATCH", body, status });
  await soloAction({ action: "start-work", version: 3 });
  await soloAction({ action: "save", version: 4, completed_items: [0], answers: { 1: false, 2: "0" }, notes: "Pressure below target" });
  await soloAction({ action: "check-out", version: 5, position: gps() });
  const soloPhotoUpload = await fetch(base + "/api/assignments/" + soloVisit.ids[0] + "/photos?source=camera", {
    method: "POST", headers: { cookie, "Content-Type": "image/png" }, body: png,
  });
  assert.equal(soloPhotoUpload.status, 201);
  const soloPhoto = await soloPhotoUpload.json();
  const soloAttachmentUpload = await fetch(base + "/api/assignments/" + soloVisit.ids[0] + "/attachments", {
    method: "POST", headers: { cookie, "Content-Type": "text/plain" }, body: "service report",
  });
  assert.equal(soloAttachmentUpload.status, 201);
  const soloAttachment = await soloAttachmentUpload.json();
  const soloAttachmentDownload = await fetch(base + "/api/assignments/" + soloVisit.ids[0] + "/attachments/" + soloAttachment.id, { headers: { cookie } });
  assert.equal(soloAttachmentDownload.status, 200);
  assert.equal(await soloAttachmentDownload.text(), "service report");
  const soloReport = { action: "submit", version: 6, completed_items: [0], notes: "Inspected the pump", customer_name: "Site supervisor" };
  const { data: missingReading } = await soloAction({ ...soloReport, outcome: "Successfully completed", answers: { 1: false } }, 400);
  assert.ok(missingReading.fields.answer_2);
  const { data: missingLeak } = await soloAction({ ...soloReport, outcome: "Successfully completed", answers: { 1: true, 2: 4 } }, 400);
  assert.ok(missingLeak.fields.answer_4);
  const { data: missingReason } = await soloAction({ ...soloReport, outcome: "Follow-up required" }, 400);
  assert.ok(missingReason.fields.outcome_reason);
  await soloAction({ ...soloReport, outcome: "Successfully completed" });
  await request("/visits/" + soloVisit.ids[0], {
    method: "PATCH", body: { action: "review", version: 7, review: "Correction requested", reason: "Add the repair handoff." },
  });
  const handoff = { action: "Replace the pressure regulator", due: "2027-03-01" };
  const otpRequest = await request("/assignments/" + soloVisit.ids[0], {
    method: "PATCH", body: { action: "request-otp", version: 8 },
  });
  assert.match(otpRequest.data.otp_code, /^\d{6}$/);
  for (let attempt = 1; attempt <= 5; attempt++) {
    const wrong = await soloAction({ action: "verify-otp", version: otpRequest.data.version, otp_code: "000000" }, 400);
    assert.match(wrong.data.fields.otp_code, attempt < 5 ? /not correct/ : /too many/i);
  }
  const locked = await soloAction({
    action: "verify-otp", version: otpRequest.data.version, otp_code: otpRequest.data.otp_code,
  }, 400);
  assert.match(locked.data.fields.otp_code, /too many/i);
  const replacementOtp = await soloAction({ action: "request-otp", version: otpRequest.data.version });
  const verifiedOtp = await soloAction({
    action: "verify-otp", version: replacementOtp.data.version, otp_code: replacementOtp.data.otp_code,
  });
  await soloAction({ ...soloReport, version: verifiedOtp.data.version, acknowledgement_method: "otp", outcome: "Follow-up required", outcome_reason: "Pump ran below target pressure.",
    answers: { 1: false, 2: 1.5 }, followup_action: handoff.action, followup_due: handoff.due });
  const { data: reviewedPump } = await request("/visits/" + soloVisit.ids[0]);
  assert.equal(reviewedPump.activity.filter((event) => event.action === "Customer OTP attempt failed").length, 5);
  assert.ok(reviewedPump.execution.started_at);
  assert.equal(reviewedPump.execution.submissions[0].answers[1], false);
  assert.equal(reviewedPump.execution.submissions[0].answers[2], 0);
  assert.equal(reviewedPump.execution.answers[2], 1.5);
  assert.deepEqual(reviewedPump.execution.followup_request, handoff);
  const handoffBody = { visit_id: soloVisit.ids[0], ...handoff, from_request: true };
  const firstFollowup = await request("/followups", { body: handoffBody, status: 201 });
  const repeatFollowup = await request("/followups", { body: handoffBody, status: 201 });
  assert.equal(firstFollowup.data.id, repeatFollowup.data.id);
  assert.equal((await request("/workspace")).data.visits.find((item) => item.id === soloVisit.ids[0]).checklist_exception, true);

  const mapLink = "/locations/pin-from-link?link=";
  const liveFetch = globalThis.fetch;
  const provider = mock.method(globalThis, "fetch", (input, options) => {
    const url = new URL(input);
    if (url.hostname === "photon.komoot.io") {
      assert.equal(url.pathname, "/api/");
      assert.equal(url.searchParams.get("q"), "Ahmedabad Junction");
      return Promise.resolve(Response.json({ features: [
        { geometry: { coordinates: [72.601, 23.0263] }, properties: { name: "Ahmedabad Junction", state: "Gujarat" } },
      ] }));
    }
    if (url.hostname !== "api.geoapify.com") return liveFetch(input, options);
    assert.equal(url.pathname, "/v1/geocode/autocomplete");
    assert.equal(url.searchParams.get("text"), "Andheri");
    assert.equal(url.searchParams.get("apiKey"), "autocomplete-test-key");
    return Promise.resolve(Response.json({ results: [
      { lat: 19.076, lon: 72.8777, formatted: "Andheri, Mumbai" },
      { lat: 999, lon: 72.9, formatted: "Invalid point" },
    ] }));
  });
  const configuredKey = config.geocodingKey;
  const secure = config.secure;
  try {
    const searchAddress = "/locations/pin-search?address=";
    assert.deepEqual((await request(searchAddress + "An")).data, []);
    assert.deepEqual((await request(searchAddress + "Andheri")).data, [
      { latitude: 19.076, longitude: 72.8777, label: "Andheri, Mumbai" },
    ]);
    await request(searchAddress + "Andheri", { useCookie: reportCookie, status: 403 });
    config.geocodingKey = undefined;
    config.secure = false;
    assert.deepEqual((await request(searchAddress + "Ahmedabad%20Junction")).data, [
      { latitude: 23.0263, longitude: 72.601, label: "Ahmedabad Junction, Gujarat" },
    ]);
    config.secure = true;
    await request(searchAddress + "Ahmedabad%20Junction", { status: 503 });
  } finally {
    config.geocodingKey = configuredKey;
    config.secure = secure;
    provider.mock.restore();
  }
  const google = "https://www.google.com/maps/place/Entrance/@19.1,72.9,17z/data=!3d19.076!4d72.8777";
  assert.deepEqual((await request(mapLink + encodeURIComponent(google))).data, { latitude: 19.076, longitude: 72.8777 });
  await request(mapLink + encodeURIComponent("https://example.org/?q=19.076,72.8777"), { status: 422 });
  await request(mapLink + encodeURIComponent(google), { useCookie: reportCookie, status: 403 });
  const { data: unpinnedSite } = await request("/locations", {
    body: { customer_id: customer.id, name: "Gate survey", address: "Mumbai", radius: 100 }, status: 201,
  });
  const fieldAtGate = (scheduled_at) => request("/visits", {
    body: { ...scheduled, scheduled_at, location_id: unpinnedSite.id, employee_id: self.id }, status: 201,
  });
  const firstPinVisit = (await fieldAtGate("2027-03-02T04:30:00.000Z")).data.ids[0];
  const assignmentFor = async (id) => (await request("/assignments")).data.find((item) => item.id === id);
  const pinDecision = (id, action, version, status = 200, useCookie = ownerCookie) => request(`/visits/${id}/site-pin`, {
    method: "PATCH", body: { action, version }, status, useCookie,
  });
  const arrive = (id, position, status = 200) => request(`/assignments/${id}`, {
    method: "PATCH", body: { action: "check-in", version: 1, suggest_site_pin: true, position }, status,
  });
  assert.equal((await assignmentFor(firstPinVisit)).site_pin_needed, true);
  await arrive(firstPinVisit, { ...gps(), accuracy: 300 }, 422);
  await arrive(firstPinVisit, gps());
  assert.equal((await assignmentFor(firstPinVisit)).verification, "Location pending review");
  await request(`/assignments/${firstPinVisit}`, {
    method: "PATCH", body: { action: "check-out", version: 2, position: gps() },
  });
  assert.ok((await request("/visits?review=true&search=gate+survey")).data.items.some((row) => row.id === firstPinVisit));
  await pinDecision(firstPinVisit, "approve", 3, 403, reportCookie);
  await pinDecision(firstPinVisit, "approve", 2, 409);
  const secondPinVisit = (await fieldAtGate("2027-03-03T04:30:00.000Z")).data.ids[0];
  await arrive(secondPinVisit, gps(19.08));
  await pinDecision(firstPinVisit, "approve", 3);
  await pinDecision(secondPinVisit, "approve", 2, 409);
  await pinDecision(secondPinVisit, "dismiss", 2);
  const reviewedArrival = await assignmentFor(firstPinVisit);
  assert.equal(reviewedArrival.execution.site_pin_review.status, "Approved");
  assert.equal(reviewedArrival.execution.check_in.result, "Site coordinates missing");
  assert.equal(reviewedArrival.verification, "Location exception");
  assert.equal((await assignmentFor(secondPinVisit)).execution.site_pin_review.status, "Dismissed");
  assert.ok(!(await request("/visits?review=true&search=gate+survey")).data.items.some((row) => row.id === firstPinVisit));
  const nextPinVisit = (await fieldAtGate("2027-03-04T04:30:00.000Z")).data.ids[0];
  assert.equal((await assignmentFor(nextPinVisit)).site_pin_needed, false);
  await arrive(nextPinVisit, gps());
  assert.equal((await assignmentFor(nextPinVisit)).verification, "Verified");

  const returnBody = { ...scheduled, workflow_id: defaultWorkflow.id, return_from: soloVisit.ids[0], employee_id: self.id, scheduled_at: "2027-03-05T04:30:00.000Z" };
  await request("/visits", { body: { ...returnBody, location_id: unpinnedSite.id }, status: 400 });
  await request("/visits", { body: { ...returnBody, occurrences: 2, interval_days: 1 }, status: 400 });
  await request("/visits", { body: { ...returnBody, return_from: nextPinVisit }, status: 409 });
  await request("/visits", { body: returnBody, useCookie: reportCookie, status: 403 });
  await request("/visits", { body: { ...returnBody, followup_id: firstFollowup.data.id + 100_000 }, status: 409 });
  const { data: returnVisit } = await request("/visits", {
    body: { ...returnBody, followup_id: firstFollowup.data.id }, status: 201,
  });
  const savedReturn = (await request("/workspace")).data.visits.find((item) => item.id === returnVisit.ids[0]);
  assert.equal(savedReturn.previous_visit_id, soloVisit.ids[0]);
  assert.equal((await request("/workspace")).data.followups.find((row) => row.id === firstFollowup.data.id).return_visit_id, savedReturn.id);
  await request("/followups/" + firstFollowup.data.id, { method: "PATCH", body: { status: "Completed" }, status: 409 });
  assert.ok((await request("/visits/" + soloVisit.ids[0])).data.activity.some((item) => item.action === "Return visit scheduled"));
  await request("/visits", { body: returnBody, status: 409 });
  await request("/visits/" + savedReturn.id, {
    method: "PATCH", body: { action: "cancel", reason: "Customer needs a new date", version: savedReturn.version },
  });
  const { data: rebooked } = await request("/visits", {
    body: { ...returnBody, return_from: savedReturn.id, scheduled_at: "2027-03-06T04:30:00.000Z" }, status: 201,
  });
  const afterRebook = (await request("/workspace")).data.visits;
  assert.equal(afterRebook.find((item) => item.id === savedReturn.id).status, "Cancelled");
  assert.equal(afterRebook.find((item) => item.id === rebooked.ids[0]).previous_visit_id, savedReturn.id);
  const rebookedFollowup = (await request("/workspace")).data.followups.find((row) => row.id === firstFollowup.data.id);
  assert.equal(rebookedFollowup.return_visit_id, rebooked.ids[0]);
  assert.equal(rebookedFollowup.status, "Open");
  const returnAction = (body) => request("/assignments/" + rebooked.ids[0], { method: "PATCH", body });
  await returnAction({ action: "check-in", version: 1, position: gps() });
  await returnAction({ action: "start-work", version: 2 });
  await returnAction({ action: "check-out", version: 3, position: gps() });
  const submittedReturn = await returnAction({
    action: "submit", version: 4, outcome: "Successfully completed",
    completed_items: [], notes: "Replaced the regulator.", customer_name: "Site supervisor",
  });
  assert.equal((await request("/workspace")).data.followups.find((row) => row.id === firstFollowup.data.id).status, "Open");
  await request("/visits/" + rebooked.ids[0], {
    method: "PATCH", body: { action: "review", version: submittedReturn.data.version, review: "Approved" },
  });
  assert.equal((await request("/workspace")).data.followups.find((row) => row.id === firstFollowup.data.id).status, "Completed");
  assert.ok((await request("/visits/" + soloVisit.ids[0])).data.activity.some((event) => event.action === "Follow-up completed"));

  await request(`/employees/${worker.id}`, {
    method: "PATCH", useCookie: ownerCookie,
    body: {
      name: "Technician", branch_id: branch, status: "Active", email: "",
      phone: "+91 22 1234 5678 ext 324", designation: "Field technician",
      employee_code: "TECH-014", reporting_manager_id: first.user.id,
      authorized_branch_ids: [branch, secondary.id],
    },
  });
  const multiBranchWorkspace = (await request("/workspace", { useCookie: ownerCookie })).data;
  const multiBranchEmployee = multiBranchWorkspace.employees.find((row) => row.id === worker.id);
  assert.deepEqual(multiBranchEmployee.authorized_branch_ids.sort(), [branch, secondary.id].sort());
  const crossBranchVisit = await request("/visits", {
    useCookie: ownerCookie,
    body: {
      location_id: defaultLocation.id, employee_id: worker.id, workflow_id: defaultWorkflow.id,
      scheduled_at: "2027-03-07T04:30:00.000Z",
    },
    status: 201,
  });
  assert.equal((await request("/workspace", { useCookie: ownerCookie })).data.visits.find((row) => row.id === crossBranchVisit.data.ids[0]).branch_id, secondary.id);
  const overdueId = crossBranchVisit.data.ids[0];
  const overdueJobs = { org_id: first.user.org_id, visit_id: overdueId, kind: "Overdue reminder" };
  await transaction(async (db) => {
    await db.visit.update({
      where: { id: overdueId }, data: { scheduled_at: new Date(Date.now() - 65 * 60_000), duration: 60 },
    });
    await db.notificationJob.updateMany({
      where: overdueJobs, data: { scheduled_for: new Date(Date.now() - 5 * 60_000) },
    });
  }, first.user.org_id);
  await processNotificationJobs();
  assert.equal(await transaction((db) => db.notificationJob.count({
    where: { ...overdueJobs, status: "Delivered" },
  }), first.user.org_id), 0);
  await request("/visits/" + overdueId, {
    method: "PATCH", useCookie: ownerCookie,
    body: { action: "mark-missed", version: 1, reason: "Employee did not arrive" }, status: 409,
  });
  await transaction((db) => db.visit.update({
    where: { id: overdueId }, data: { scheduled_at: new Date(Date.now() - 90 * 60_000) },
  }), first.user.org_id);
  assert.ok(await processNotificationJobs() > 0);
  assert.ok(await transaction((db) => db.notificationJob.count({
    where: { ...overdueJobs, status: "Delivered" },
  }), first.user.org_id) > 0);
  const afterReminder = (await request("/workspace", { useCookie: ownerCookie })).data.visits.find((row) => row.id === overdueId);
  assert.equal(afterReminder.status, "Scheduled");
  assert.equal(afterReminder.version, 1);
  const employeeHistory = await request(`/employees/${worker.id}/history`, { useCookie: ownerCookie });
  assert.ok(employeeHistory.data.metrics.total >= 1);
  assert.ok(employeeHistory.data.visits.some((row) => row.id === crossBranchVisit.data.ids[0] && row.branch === "Pune"));
  const scheduledReport = await request("/reports/exports/schedules", {
    method: "POST", useCookie: ownerCookie, body: { frequency: "daily", report_kind: "visits" }, status: 201,
  });
  assert.equal(scheduledReport.data.active, true);
  await transaction((db) => db.reportSchedule.update({ where: { id: scheduledReport.data.id }, data: { next_run: new Date(Date.now() - 60_000) } }), first.user.org_id);
  assert.equal(await processScheduledReports(), 1);
  const scheduledExports = await request("/reports/exports", { useCookie: ownerCookie });
  assert.equal(scheduledExports.data.exports[0].status, "Completed");
  const generatedExport = await transaction((db) => db.reportExport.findUnique({ where: { id: scheduledExports.data.exports[0].id }, select: { content: true } }), first.user.org_id);
  assert.match(generatedExport.content, /Visit ID/);
  await request(`/reports/exports/schedules/${scheduledReport.data.id}/cancel`, { method: "PATCH", useCookie: ownerCookie, body: {} });
  await request("/organization", { method: "PATCH", useCookie: ownerCookie, body: { evidence_retention_days: 1 } });
  const preservationHold = await request("/organization/preservation-holds", {
    method: "POST", useCookie: ownerCookie, body: { visit_id: soloVisit.ids[0], reason: "Contract dispute review" }, status: 201,
  });
  assert.equal(preservationHold.data.status, "Active");
  assert.equal((await request("/workspace", { useCookie: ownerCookie })).data.preservationHolds[0].reason, "Contract dispute review");
  const retainedEvidence = await transaction((db) => db.visitPhoto.findMany({ where: { org_id: first.user.org_id, visit_id: soloVisit.ids[0] }, select: { id: true } }), first.user.org_id);
  await sql.exec("reset role");
  await sql.query("update fieldvisit.visit_photos set created_at=$1 where org_id=$2 and id = any($3::integer[])", [new Date(Date.now() - 2 * 24 * 60 * 60 * 1000), first.user.org_id, retainedEvidence.map((row) => row.id)]);
  await sql.exec("set role fieldvisit_app");
  assert.equal(await processEvidenceRetention(), 0);
  assert.equal(await transaction((db) => db.visitPhoto.count({ where: { org_id: first.user.org_id, id: soloPhoto.id } }), first.user.org_id), 1);
  await request(`/organization/preservation-holds/${preservationHold.data.id}/release`, { method: "PATCH", useCookie: ownerCookie, body: {} });
  assert.equal(await processEvidenceRetention(), retainedEvidence.length);
  assert.equal(await transaction((db) => db.visitPhoto.count({ where: { org_id: first.user.org_id, id: soloPhoto.id } }), first.user.org_id), 0);
  assert.ok((await request("/visits/" + soloVisit.ids[0], { useCookie: ownerCookie })).data.activity.some((item) => item.action === "Evidence retention applied"));

  async function submitApprovalFixture(acknowledgement, offline = false) {
    const scheduledAt = new Date(Date.now() - 60_000).toISOString();
    const { data: booking } = await request("/visits", {
      useCookie: ownerCookie, status: 201, body: {
        ...scheduled, employee_id: self.id, workflow_id: defaultWorkflow.id, scheduled_at: scheduledAt, override: true,
      },
    });
    const id = booking.ids[0];
    const act = (body, status = 200) => request("/assignments/" + id, {
      method: "PATCH", useCookie: ownerCookie, body, status,
    });
    await act({ action: "check-in", position: gps(), offline_captured: offline, version: 1 });
    await act({ action: "start-work", version: 2 });
    await act({ action: "check-out", position: gps(), version: 3 });
    await act({ action: "submit", version: 4, outcome: "Successfully completed", notes: "Completed service.",
      completed_items: [], ...acknowledgement });
    const { data: snapshot } = await request("/workspace", { useCookie: ownerCookie });
    return { id, act, review: snapshot.visits.find((visit) => visit.id === id).review };
  }
  assert.equal((await submitApprovalFixture({ customer_name: "Site supervisor" })).review, "Pending review");
  await request("/organization", { method: "PATCH", useCookie: ownerCookie, body: { approval_policy: "Automatic approval" } });
  const automatic = await submitApprovalFixture({ customer_name: "Site supervisor" });
  assert.equal(automatic.review, "Approved");
  const autoApprovedDetail = (await request("/visits/" + automatic.id, { useCookie: ownerCookie })).data;
  assert.ok(autoApprovedDetail.activity.some((event) => event.action === "Approved" && event.actor === "FieldVisit automation"));
  await automatic.act({ action: "save", version: 5, notes: "Changed" }, 409);
  assert.equal((await submitApprovalFixture({ acknowledgement_reason: "Customer unavailable" })).review, "Pending review");
  assert.equal((await submitApprovalFixture({ customer_name: "Site supervisor" }, true)).review, "Pending review");

  if (process.env.FIELDVISIT_BROWSER_TEST === "1") {
    const reference = "BROWSER-SMOKE";
    const { data: browserEmployee } = await request("/employees", {
      useCookie: ownerCookie, status: 201,
      body: { name: "Browser Technician", branch_id: branch, email: identities.browser[1], invite: true },
    });
    const browserLogin = await request("/auth/email", {
      useCookie: "", body: {
        accessToken: "browser", invitation: new URL(browserEmployee.invitation).searchParams.get("invite"),
      },
    });
    const { data: browserVisit } = await request("/visits", {
      useCookie: ownerCookie, status: 201, body: {
        ...scheduled, employee_id: browserEmployee.id, workflow_id: defaultWorkflow.id,
        scheduled_at: new Date(Date.now() - 60_000).toISOString(), work_order_reference: reference, override: true,
      },
    });
    const { verifyBrowserWorkflow } = await import("./browser-workflow.mjs");
    await verifyBrowserWorkflow({
      createApp, config, ownerCookie, technicianCookie: browserLogin.cookie, reference, visitId: browserVisit.ids[0],
    });
  }

  const closureName = "Disposable closure workspace";
  const closureLogin = await request("/auth/google", {
    useCookie: "", body: { accessToken: "closure", name: "Closure Owner", organization: closureName },
  });
  const closeRequest = (path, options = {}) => request(path, { ...options, useCookie: closureLogin.cookie });
  const { data: closure } = await closeRequest("/workspace");
  const closureOrg = closure.user.org_id;
  const closureBranch = closure.branches[0].id;
  const { data: closureEmployee } = await closeRequest("/employees", {
    body: { name: "Closure Owner", branch_id: closureBranch, self: true }, status: 201,
  });
  const { data: closureCustomer } = await closeRequest("/customers", {
    body: { name: "Disposable customer", branch_id: closureBranch }, status: 201,
  });
  const { data: closureSite } = await closeRequest("/locations", {
    body: { name: "Disposable site", customer_id: closureCustomer.id, address: "Mumbai" }, status: 201,
  });
  const { data: closureType } = await closeRequest("/workflows", { body: { name: "Inspection" }, status: 201 });
  await closeRequest("/visits", {
    body: { employee_id: closureEmployee.id, location_id: closureSite.id, workflow_id: closureType.id, scheduled_at: scheduled.scheduled_at },
    status: 201,
  });
  assert.ok((await closeRequest("/notifications")).data.total > 0);
  await request("/platform/organizations/" + closureOrg, { useCookie: passwordLogin.cookie });
  const { data: closureSchedule } = await closeRequest("/reports/exports/schedules", {
    body: { report_kind: "visits", frequency: "daily" }, status: 201,
  });
  await transaction((db) => db.reportExport.create({
    data: { org_id: closureOrg, requested_by: closure.user.id, schedule_id: closureSchedule.id, status: "Completed", content: "test export" },
  }), closureOrg);
  const { data: closureDeletion } = await closeRequest("/organization/data-requests", {
    body: { kind: "deletion", reason: "Exercise workspace closure in the isolated test database." }, status: 201,
  });
  const deletionRoute = "/organization/data-requests/" + closureDeletion.id;
  await closeRequest(deletionRoute + "/schedule", { body: { confirmation: closureName } });
  await closeRequest(deletionRoute + "/execute", { body: { confirmation: closureName }, status: 409 });
  await transaction((db) => db.dataRequest.update({
    where: { id: closureDeletion.id }, data: { execute_after: new Date(Date.now() - 60_000) },
  }), closureOrg);
  await request(deletionRoute + "/execute", { useCookie: ownerCookie, body: { confirmation: closureName }, status: 404 });
  await closeRequest(deletionRoute + "/execute", { body: { confirmation: "Wrong name" }, status: 400 });
  assert.equal((await closeRequest(deletionRoute + "/execute", { body: { confirmation: closureName } })).data.deleted, true);
  await closeRequest("/workspace", { status: 401 });
  assert.equal(await database().organization.count({ where: { id: closureOrg } }), 0);
  assert.equal((await request("/workspace", { useCookie: ownerCookie })).data.user.org_id, first.user.org_id);

  await sql.exec("reset role");
  assert.equal(
    (
      await sql.query(
        "select count(*)::int as total from fieldvisit.platform_access_log",
      )
    ).rows[0].total,
    6,
  );
  await sql.exec("set role fieldvisit_app");
  console.log(
    "Passed: PostgreSQL migration and runtime role, Google and verified email sessions against a mock provider, idempotent platform seed and workspace access audit, tenant and branch isolation, invitations, recurring visits, conflicts, optimistic concurrency, checklist history, follow-ups, and technician assignment access.",
  );
} finally {
  app.close();
  oauth.close();
  await database().$disconnect();
  await pgServer.stop();
  await sql.close();
}
