# FieldVisit

FieldVisit’s manager web app uses React, TypeScript, and Vite. The TypeScript Express server owns permissions, scheduling, and session management. Supabase provides hosted PostgreSQL and Google OAuth.

## Run locally

Install Node.js 24 and run:

```powershell
npm ci
Copy-Item web/.env.example web/.env
Copy-Item server/.env.example server/.env
```

### Set up the hosted project

In a trusted local shell or `server/.env`, provide the Supabase project URL as `SUPABASE_URL`, its publishable key as `SUPABASE_PUBLISHABLE_KEY`, and a project administrator's direct or session-pooler connection as `ADMIN_DATABASE_URL`. Copy the connection details from Supabase's Connect panel. Use the Supabase CA certificate in the connection parameters when required. [Database connection and TLS](https://supabase.com/docs/guides/database/connecting-to-postgres)

Run `npm run setup:supabase` at the repository root. It applies the FieldVisit SQL migrations, creates and verifies the restricted runtime role, and writes the frontend and API environment files. If the runtime role already exists, supply its current `DATABASE_URL`; the setup command preserves its password.

Set `SUPABASE_ACCESS_TOKEN` to let the same command configure Supabase Auth, including the app redirect and email confirmation and recovery templates. Set `APP_ORIGIN` to the frontend's origin. Supply `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to configure Google, with the Supabase `/auth/v1/callback` registered in Google Cloud. Supply `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL` to configure your mail provider. Keep the administrator URL, the management token, and provider secrets local. [Supabase Auth configuration API](https://supabase.com/docs/reference/api/v1-update-auth-service-config)

If you apply migrations from the Supabase dashboard, run the files in [server/supabase/migrations](server/supabase/migrations) in order and then apply [the runtime role grants](server/supabase/runtime-role.sql). Set a strong password on `fieldvisit_app` and use that role in `DATABASE_URL`. For an existing project, apply only the migrations it has not run yet.

Run `npm run dev` and open `http://127.0.0.1:5173`. Use **Create a workspace** for the first company owner. The owner can invite a branch manager or reporting user from **Settings > Team access**.

## Sign-in and access

FieldVisit supports Google and email/password. Use the invited email address to join a team. Invitations expire in seven days and can be cancelled or replaced in **Settings > Team access**. **Settings > Account** includes profile and session controls.

For an existing database, apply any migration it has not run yet in order. The platform admin migration grants the existing runtime role permission to read the grant table and record platform access.

### Configure email confirmation and reset

Enable the Email provider and **Confirm email** in Supabase Auth. Set **Site URL** to the public frontend (or the Vite URL during local development). Add these links to the corresponding Supabase Auth email templates:

- Confirm signup: `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=email`
- Reset password: `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=recovery`

Configure custom SMTP for customer addresses. The built-in Supabase sender is limited to project team addresses. The seed command confirms a new administrator directly, so first sign-in with the seeded password works independently of SMTP. [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates) | [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

### Seed your platform administrator

In a trusted local shell, set `PLATFORM_ADMIN_EMAIL` to your email, `PLATFORM_ADMIN_NAME` to your name, and `PLATFORM_ADMIN_PASSWORD` to a strong password of 12 to 72 bytes for a new account. Set `SUPABASE_SECRET_KEY` (or the legacy `SUPABASE_SERVICE_ROLE_KEY`) and `ADMIN_DATABASE_URL` for the same project. Use the administrator PostgreSQL connection for this command; `DATABASE_URL` remains the restricted API role connection. Keep seed secrets out of source control and hosting environment variables.

Run `npm run seed:admin` from the repository root. An already linked FieldVisit account with the same verified address gets the platform role and keeps its existing login credentials. The seeded administrator can see workspace names, usage totals, team accounts and recent visit statuses under **Platform admin**. Viewing a workspace's usage writes a platform audit record. Workspace routes still enforce tenant permissions.

## Source layout

- `web/` owns the React source, Vite config, Cloudflare proxy, and frontend environment. Its build output is `web/dist/`.
- `server/` owns the Express API, PostgreSQL migrations, and integration tests. API modules separate routes, controllers, business logic, and Prisma repositories. Its build output is `server/dist/`.
- `shared/` contains the type-only `@fieldvisit/contracts` workspace.
- The root npm workspace coordinates installs and commands with one lockfile.

Run `npm run dev` at the root to start the frontend on port 5173 and the API on port 3001. Use `npm run dev:web` or `npm run dev:api` to start either app individually.

Prisma Client uses the PostgreSQL adapter and the models in [server/prisma/schema.prisma](server/prisma/schema.prisma). The build regenerates Prisma Client. The versioned Supabase SQL migrations manage the physical schema, including row-level security, check constraints, and the restricted database role.

The private PostgreSQL schema applies row-level security to operational data. The Express session determines the organization, and the API constrains requests by branch and role. Scheduling stores each visit’s checklist, checks for conflicts under a database lock, and writes an activity entry in the same transaction as the change.

## Build and release

```text
npm run check
npm test
npm run build
npm start
npm run --silent sbom
```

The integration test starts an isolated local PostgreSQL instance and a mock Google identity endpoint. It checks tenant and branch isolation, scoped invitations, schedules, conflicts, checklist history, and audit records without using hosted credentials.

The SBOM command emits CycloneDX JSON for the runtime npm dependency tree. Keep the output with the release commit.

Express can serve the built React files from `web/dist/` and the API from the same address. When using that mode, set `APP_ORIGIN` to the browser-facing HTTPS origin in production.

For split hosting, put the static build on Cloudflare Workers and an Express process on a Node host. Render’s free web service is one pilot option and sleeps after inactivity. Set `HOST=0.0.0.0`, `NODE_ENV=production`, the database URL, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY` on the Node host. Set `APP_ORIGIN` to the Cloudflare origin and allow its root URL in Supabase Auth. Configure Cloudflare’s `API_ORIGIN` with your Express host’s HTTPS origin and run Wrangler from `web/` using `web/wrangler.jsonc`. The proxy keeps browser API requests and cookies on the frontend origin. [Render hosting](https://render.com/docs/your-first-deploy) · [Cloudflare static assets](https://developers.cloudflare.com/workers/static-assets/)

Use `npm run build --workspace @fieldvisit/web` or `npm run build --workspace @fieldvisit/server` when deploying just one application. Run dependency installation from the repository root so npm can link the shared contracts.

## Web milestone

The manager workspace covers company setup, team invitations, branches, employee and customer directories, customer locations, visit types, scheduling and recurring assignments, visit changes and activity history, follow-ups, dashboard, calendar, and CSV reporting. Technician capture, offline sync, evidence and customer acknowledgements, billing, and the remaining commercial-release workflows in [the PRD](prd.md) are later work.
