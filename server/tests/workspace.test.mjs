import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import http from "node:http";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const sql = await PGlite.create();
await sql.exec(
  await readFile(
    new URL(
      "../supabase/migrations/202611290001_fieldvisit.sql",
      import.meta.url,
    ),
    "utf8",
  ),
);
for (const migration of [
  "migrations/202611290002_account_access.sql",
  "migrations/202611290003_platform_admin.sql",
  "runtime-role.sql",
])
  await sql.exec(
    await readFile(
      new URL("../supabase/" + migration, import.meta.url),
      "utf8",
    ),
  );
await sql.exec("set role fieldvisit_app");
const pgServer = new PGLiteSocketServer({ db: sql, port: 0 });
await pgServer.start();
process.env.DATABASE_URL =
  "postgresql://fieldvisit_app@" + pgServer.getServerConn() + "/postgres";
process.env.DATABASE_POOL_SIZE = "1";
process.env.APP_ORIGIN = "http://127.0.0.1:5173";
const identities = {
  owner: ["11111111-1111-4111-8111-111111111111", "owner@example.test"],
  manager: ["22222222-2222-4222-8222-222222222222", "manager@example.test"],
  other: ["33333333-3333-4333-8333-333333333333", "other@example.test"],
  platform: ["44444444-4444-4444-8444-444444444444", "platform@example.test"],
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
const { database, transaction } = await import("../src/db.ts");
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
  const { data: secondary } = await request("/branches", {
    body: { name: "Pune" },
    status: 201,
  });
  const { data: worker } = await request("/employees", {
    body: { name: "Technician", branch_id: branch },
    status: 201,
  });
  const { data: customer } = await request("/customers", {
    body: { name: "Factory", branch_id: branch },
    status: 201,
  });
  const { data: location } = await request("/locations", {
    body: { customer_id: customer.id, name: "Main office", address: "Mumbai" },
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
  };
  const { data: series } = await request("/visits", {
    body: { ...scheduled, occurrences: 2, interval_days: 7 },
    status: 201,
  });
  assert.equal(series.ids.length, 2);
  const visit = series.ids[0];
  await request("/visits", { body: scheduled, status: 409 });
  await request("/workflows/" + workflow.id, {
    method: "PATCH",
    body: { name: "Inspection", checklist: "New checklist" },
  });
  await request("/visits/" + visit, {
    method: "PATCH",
    body: {
      action: "reschedule",
      version: 1,
      reason: "Customer requested",
      scheduled_at: "2027-02-13T04:30:00.000Z",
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
  assert.equal(
    ownerWorkspace.visits.find((row) => row.id === visit).checklist,
    "Check filter",
  );
  assert.equal(ownerWorkspace.followups[0].due, "2027-02-28");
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
  const { data: managerWorkspace } = await request("/workspace");
  assert.equal(managerWorkspace.user.role, "manager");
  assert.deepEqual(
    managerWorkspace.branches.map((row) => row.id),
    [secondary.id],
  );
  assert.equal(managerWorkspace.visits.length, 0);
  await request("/visits/" + visit, { status: 404 });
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
  await request("/auth/logout", { body: {} });
  await request("/workspace", { status: 401 });
  cookie = ownerCookie;
  await transaction(
    (db) =>
      db.visit.update({
        where: { id: series.ids[1] },
        data: { status: "Missed" },
      }),
    first.user.org_id,
  );
  const { data: replacement } = await request("/visits/" + series.ids[1], {
    method: "PATCH",
    body: {
      action: "reschedule",
      version: 1,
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
  await request("/visits/" + visit, { status: 404 });
  await sql.exec("reset role");
  assert.equal(
    (
      await sql.query(
        "select count(*)::int as total from fieldvisit.platform_access_log",
      )
    ).rows[0].total,
    1,
  );
  await sql.exec("set role fieldvisit_app");
  console.log(
    "Passed: PostgreSQL migration and runtime role, Google and verified email sessions against a mock provider, idempotent platform seed and workspace access audit, tenant and branch isolation, invitations, recurring visits, conflicts, optimistic concurrency, checklist history, and follow-ups.",
  );
} finally {
  app.close();
  oauth.close();
  await database().$disconnect();
  await pgServer.stop();
  await sql.close();
}
