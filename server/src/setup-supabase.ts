import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { Client } from "pg";
import { config } from "./config.js";

const migrations = [
  [
    "202611290001_fieldvisit.sql",
    "select to_regclass('fieldvisit.organizations') is not null as applied",
  ],
  [
    "202611290002_account_access.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='users' and column_name='disabled_at') as applied",
  ],
  [
    "202611290003_platform_admin.sql",
    "select to_regclass('fieldvisit.platform_admins') is not null as applied",
  ],
  [
    "202611300001_technician_access.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='users' and column_name='employee_id') as applied",
  ],
  [
    "202611300002_visit_execution.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='visits' and column_name='execution') as applied",
  ],
  [
    "202611300003_visit_photos.sql",
    "select to_regclass('fieldvisit.visit_photos') is not null as applied",
  ],
  [
    "202611300004_visit_notifications.sql",
    "select to_regclass('fieldvisit.visit_notifications') is not null as applied",
  ],
  [
    "202611300005_directory_details.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='locations' and column_name='arrival_instructions') as applied",
  ],
  [
    "202611300006_structured_checklists.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='visits' and column_name='checklist_items') as applied",
  ],
  [
    "202611300007_customer_site_profile.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='customers' and column_name='customer_code') as applied",
  ],
  [
    "202611300008_branch_dispatch.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='branches' and column_name='dispatch_phone') as applied",
  ],
  [
    "202612010001_workspace_settings.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='organizations' and column_name='role_permissions') as applied",
  ],
] as const;

function verifyProjectConnection(
  project: string,
  value: string,
  label: string,
) {
  const url = new URL(value);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.password)
    throw new Error(
      label + " must be a PostgreSQL connection with a password.",
    );
  const direct = url.hostname === "db." + project + ".supabase.co";
  const pooled =
    url.hostname.endsWith(".pooler.supabase.com") &&
    decodeURIComponent(url.username).endsWith("." + project);
  if (!direct && !pooled)
    throw new Error(label + " does not match the configured Supabase project.");
  url.searchParams.set("sslmode", "verify-full");
  return url;
}

function publicKey(key: string) {
  if (key.startsWith("sb_publishable_")) return true;
  try {
    return (
      JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString())
        .role === "anon"
    );
  } catch {
    return false;
  }
}

async function writeEnv(path: URL, updates: Record<string, string>) {
  let original = "";
  try {
    original = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const used = new Set<string>();
  const lines = original.split(/\r?\n/).map((line) => {
    const key = line.match(
      /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/,
    )?.[1];
    if (!key || !Object.hasOwn(updates, key)) return line;
    used.add(key);
    return key + "=" + JSON.stringify(updates[key]);
  });
  for (const [key, value] of Object.entries(updates))
    if (!used.has(key)) lines.push(key + "=" + JSON.stringify(value));
  await writeFile(path, lines.join("\n").trimEnd() + "\n", { mode: 0o600 });
}

async function applyDatabaseSetup(admin: URL, project: string) {
  const savedRuntime = config.databaseUrl
    ? verifyProjectConnection(project, config.databaseUrl, "DATABASE_URL")
    : undefined;
  const adminClient = new Client({
    connectionString: admin.toString(),
    connectionTimeoutMillis: 10_000,
  });
  await adminClient.connect();
  try {
    await adminClient.query("select pg_advisory_lock($1)", [64852090]);
    const role = await adminClient.query(
      "select rolcanlogin,rolsuper,rolbypassrls from pg_roles where rolname='fieldvisit_app'",
    );
    const existingRole = role.rows[0];
    if (
      existingRole &&
      (!existingRole.rolcanlogin ||
        existingRole.rolsuper ||
        existingRole.rolbypassrls)
    ) {
      throw new Error(
        "The existing fieldvisit_app role has incompatible privileges.",
      );
    }
    if (existingRole && !savedRuntime) {
      throw new Error(
        "The fieldvisit_app role already exists. Set its current DATABASE_URL before rerunning setup.",
      );
    }
    const expectedUsername = decodeURIComponent(admin.username).includes(".")
      ? "fieldvisit_app." + project
      : "fieldvisit_app";
    if (
      savedRuntime &&
      decodeURIComponent(savedRuntime.username).split(".")[0] !==
        "fieldvisit_app"
    ) {
      throw new Error(
        "DATABASE_URL must use the restricted fieldvisit_app role.",
      );
    }
    for (const [name, marker] of migrations) {
      if ((await adminClient.query(marker)).rows[0].applied) continue;
      await adminClient.query(
        await readFile(
          new URL("../supabase/migrations/" + name, import.meta.url),
          "utf8",
        ),
      );
      console.log("Applied " + name);
    }
    const runtime = savedRuntime ?? new URL(admin);
    if (!savedRuntime) {
      runtime.username = expectedUsername;
      runtime.password = randomBytes(36).toString("base64url");
    }
    if (!existingRole) {
      const password = decodeURIComponent(runtime.password);
      const { rows } = await adminClient.query(
        "select format('create role fieldvisit_app login nobypassrls password %L',$1::text) as ddl",
        [password],
      );
      await adminClient.query(rows[0].ddl);
    }
    const grants = await readFile(
      new URL("../supabase/runtime-role.sql", import.meta.url),
      "utf8",
    );
    await adminClient.query(
      grants
        .split(/\r?\n/)
        .filter((line) => !line.startsWith("create role "))
        .join("\n"),
    );
    const check = new Client({
      connectionString: runtime.toString(),
      connectionTimeoutMillis: 10_000,
    });
    await check.connect();
    try {
      const { rows } = await check.query(
        "select current_user as role,row_security_active('fieldvisit.visits') as rls,(select count(*)::int from fieldvisit.visits) as visible",
      );
      if (
        rows[0].role !== "fieldvisit_app" ||
        !rows[0].rls ||
        rows[0].visible !== 0
      )
        throw new Error(
          "The runtime connection did not pass the tenant isolation check.",
        );
    } finally {
      await check.end();
    }
    return runtime.toString();
  } finally {
    await adminClient.end();
  }
}

async function configureAuth(project: string, origin: string) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) {
    console.log(
      "Hosted Auth settings require a Supabase management access token.",
    );
    return;
  }
  const headers = {
    Authorization: "Bearer " + token,
    "Content-Type": "application/json",
  };
  const endpoint =
    "https://api.supabase.com/v1/projects/" + project + "/config/auth";
  const response = await fetch(endpoint, {
    headers,
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok)
    throw new Error(
      "Supabase Auth settings could not be read (HTTP " +
        response.status +
        ").",
    );
  const previous = (await response.json()) as {
    uri_allow_list?: string | null;
  };
  const redirects = new Set(
    (previous.uri_allow_list || "").split(",").filter(Boolean),
  );
  redirects.add(origin + "/");
  const patch: Record<string, unknown> = {
    site_url: origin,
    uri_allow_list: [...redirects].join(","),
    external_email_enabled: true,
    mailer_autoconfirm: false,
    mailer_templates_confirmation_content:
      '<p><a href="{{ .SiteURL }}/?token_hash={{ .TokenHash }}&amp;type=email">Confirm your FieldVisit email</a></p>',
    mailer_templates_recovery_content:
      '<p><a href="{{ .SiteURL }}/?token_hash={{ .TokenHash }}&amp;type=recovery">Reset your FieldVisit password</a></p>',
  };
  const googleId = process.env.GOOGLE_CLIENT_ID;
  const googleSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (googleId && googleSecret)
    Object.assign(patch, {
      external_google_enabled: true,
      external_google_client_id: googleId,
      external_google_secret: googleSecret,
    });
  const smtp = {
    smtp_host: process.env.SMTP_HOST,
    smtp_port: process.env.SMTP_PORT,
    smtp_user: process.env.SMTP_USER,
    smtp_pass: process.env.SMTP_PASSWORD,
    smtp_admin_email: process.env.SMTP_FROM_EMAIL,
  };
  if (Object.values(smtp).every(Boolean))
    Object.assign(patch, { ...smtp, smtp_sender_name: "FieldVisit" });
  const result = await fetch(endpoint, {
    method: "PATCH",
    headers,
    body: JSON.stringify(patch),
    signal: AbortSignal.timeout(15_000),
  });
  if (!result.ok)
    throw new Error(
      "Supabase Auth settings could not be updated (HTTP " +
        result.status +
        ").",
    );
  console.log(
    "Configured email signup, recovery templates, and redirects in Supabase.",
  );
  if (!(googleId && googleSecret))
    console.log(
      "Google provider settings were left as configured in Supabase.",
    );
  if (!Object.values(smtp).every(Boolean))
    console.log("SMTP settings were left as configured in Supabase.");
}

async function setup() {
  const adminUrl = process.env.ADMIN_DATABASE_URL;
  const url = config.supabaseUrl;
  const key = config.supabaseKey;
  if (!adminUrl || !url || !key)
    throw new Error(
      "Set ADMIN_DATABASE_URL, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY for the hosted project.",
    );
  const project = new URL(url).hostname.match(
    /^([a-z0-9]+)\.supabase\.co$/,
  )?.[1];
  if (!project || !publicKey(key))
    throw new Error(
      "Use the hosted Supabase project URL and a publishable or legacy anon key.",
    );
  const admin = verifyProjectConnection(
    project,
    adminUrl,
    "ADMIN_DATABASE_URL",
  );
  const databaseUrl = await applyDatabaseSetup(admin, project);
  await writeEnv(new URL("../.env", import.meta.url), {
    DATABASE_URL: databaseUrl,
    SUPABASE_URL: url,
    SUPABASE_PUBLISHABLE_KEY: key,
  });
  await writeEnv(new URL("../../web/.env", import.meta.url), {
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_PUBLISHABLE_KEY: key,
  });
  console.log(
    "Saved and verified the FieldVisit database and environment settings.",
  );
  await configureAuth(project, new URL(config.appOrigin).origin);
}

setup().catch((error) => {
  const known =
    error instanceof Error &&
    !("code" in error) &&
    !(error instanceof TypeError);
  console.error(
    known
      ? error.message
      : "Supabase setup failed. Check the project connection, TLS settings, and administrator permissions.",
  );
  process.exitCode = 1;
});
