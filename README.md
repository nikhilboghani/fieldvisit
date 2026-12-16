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

Set `SUPABASE_ACCESS_TOKEN` to let the same command configure Supabase Auth, including the app redirect and email confirmation and recovery templates. Set `APP_ORIGIN` to the frontend's origin. Supply `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to configure Google, with the Supabase `/auth/v1/callback` registered in Google Cloud. Supply `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL` to configure the SMTP provider that sends signup confirmation, password reset, and invitation-related authentication email. The setup command applies these values to Supabase Auth only when all five SMTP values are present; otherwise, signup confirmation remains dependent on the provider configured in the Supabase dashboard. To deliver customer acknowledgement codes by SMS, set `SMS_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_FROM_NUMBER`; without these, FieldVisit uses the secure manual handoff. Keep the administrator URL, the management token, and provider secrets local. [Supabase Auth configuration API](https://supabase.com/docs/reference/api/v1-update-auth-service-config)

For payment-provider reconciliation, configure `STRIPE_WEBHOOK_SECRET` and include the workspace `organization_id` in the Stripe object metadata. Send Stripe events to `/api/billing/webhook`; duplicate events are ignored and payment failures update the auditable billing ledger.

If you apply migrations from the Supabase dashboard, run the files in [server/supabase/migrations](server/supabase/migrations) in order and then apply [the runtime role grants](server/supabase/runtime-role.sql). Set a strong password on `fieldvisit_app` and use that role in `DATABASE_URL`. For an existing project, apply only the migrations it has not run yet.

Run `npm run dev` and open `http://127.0.0.1:5173`. Use **Create a workspace** for the first company owner. The owner can invite a branch manager or reporting user from **Settings > Team access**.

## Sign-in and access

FieldVisit supports Google and email/password. Use the invited email address to join a team. Invitations expire in seven days and can be cancelled or replaced in **Settings > Team access**. **Settings > Account** includes profile and session controls.

For an existing database, apply any migration it has not run yet in order. The platform admin migration grants the existing runtime role permission to read the grant table and record platform access.

### Configure email confirmation and reset

Enable the Email provider and **Confirm email** in Supabase Auth. Set **Site URL** to the public frontend (or the Vite URL during local development). Add these links to the corresponding Supabase Auth email templates:

- Confirm signup: `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=email`
- Reset password: `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=recovery`

Configure custom SMTP for customer addresses. The built-in Supabase sender is limited to project team addresses. For public signup, put the SMTP values in `server/.env` and run `npm run setup:supabase`; then test **Create a workspace**, **Resend confirmation**, and **Forgot password** using a real external email address. The seed command confirms a new administrator directly, so first sign-in with the seeded password works independently of SMTP. [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates) | [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

### Seed your platform administrator

In a trusted local shell, set `PLATFORM_ADMIN_EMAIL` to your email, `PLATFORM_ADMIN_NAME` to your name, and `PLATFORM_ADMIN_PASSWORD` to a strong password of 12 to 72 bytes for a new account. Set `SUPABASE_SECRET_KEY` (or the legacy `SUPABASE_SERVICE_ROLE_KEY`) and `ADMIN_DATABASE_URL` for the same project. Use the administrator PostgreSQL connection for this command; `DATABASE_URL` remains the restricted API role connection. Keep seed secrets out of source control and hosting environment variables.

Run `npm run seed:admin` from the repository root. An already linked FieldVisit account with the same verified address gets the platform role and keeps its existing login credentials. The seeded administrator can see workspace names, usage totals, team accounts and recent visit statuses under **Platform admin**. Viewing a workspace's usage writes a platform audit record. Workspace routes still enforce tenant permissions.

## Source layout

The canonical product workflow, role ownership, visit state transitions, handoff checks, and pending implementation gates are documented in [WORKFLOW.md](WORKFLOW.md). Use it as the shared contract when changing product behavior.

- `web/` owns the React source, Vite config, Cloudflare proxy, and frontend environment. Its build output is `web/dist/`.
- `server/` owns the Express API, PostgreSQL migrations, and integration tests. API modules separate routes, controllers, business logic, and Prisma repositories. Its build output is `server/dist/`.
- `shared/` contains the API contracts and phone validation used by the web and server workspaces.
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

Run `npm run test:browser --workspace @fieldvisit/server` for the signed-in browser workflow. It builds the web app and uses the same isolated database with test accounts. The test uses installed Microsoft Edge on Windows. Set `FIELDVISIT_BROWSER_EXECUTABLE` to a Chromium-based browser executable to use another installation.

Use `GET /api/ready` for deployment health checks. It returns 503 until the runtime role and migration markers pass and Auth is configured. `GET /api/health` reports whether the API process responds.

For paid workspaces, Billing opens the Stripe customer portal for plan and payment-method changes. Enable those features and the intended price IDs in the Stripe portal configuration. FieldVisit applies changes after signed webhook confirmation. Checkout uses payment-confirmed events, including asynchronous payment success for delayed methods.

The SBOM command emits CycloneDX JSON for the runtime npm dependency tree. Keep the output with the release commit.

Express can serve the built React files from `web/dist/` and the API from the same address. When using that mode, set `APP_ORIGIN` to the browser-facing HTTPS origin in production.

For split hosting, put the static build on Cloudflare Workers and an Express process on a Node host. Render’s free web service is one pilot option and sleeps after inactivity. Set `HOST=0.0.0.0`, `NODE_ENV=production`, the database URL, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY` on the Node host. Set `APP_ORIGIN` to the Cloudflare origin and allow its root URL in Supabase Auth. Configure Cloudflare’s `API_ORIGIN` with your Express host’s HTTPS origin and run Wrangler from `web/` using `web/wrangler.jsonc`. The proxy keeps browser API requests and cookies on the frontend origin. [Render hosting](https://render.com/docs/your-first-deploy) · [Cloudflare static assets](https://developers.cloudflare.com/workers/static-assets/)

Use `npm run build --workspace @fieldvisit/web` or `npm run build --workspace @fieldvisit/server` when deploying just one application. Run dependency installation from the repository root so npm can link the shared contracts.

## Web milestone

The manager workspace covers company setup, team invitations, branches, employee and customer directories, customer locations, visit types, scheduling and recurring assignments, visit changes and activity history, follow-ups, dashboard, calendar, and CSV reporting.

### Field employee access

Apply the technician access migration before running the updated API. In **Employees > Add employee**, enter an email address and select **Create a sign-in invitation** to get a link when you save. For an existing employee, open **Settings > Team access > Invite team member** and select **Field employee**. Share the invitation link with the employee. After accepting it with the listed email address, they can open **My visits** to see their assignments by date, including the location, instructions, and checklist.

### Run a visit from scheduling to approval

In **Add customer**, choose **Add location** to enter a service address. Use **Add another location** for additional sites, then **Save customer** to save them together. You can also save a customer without any sites. When creating a customer from the scheduler, the first new site is selected automatically and you can switch to another before scheduling.

1. In **Employees**, invite a field employee. If you run visits yourself, select **Add myself** in the employee form to use your existing workspace sign-in.
2. In **Customers**, choose **Add location** and enter a name. Search in the street address field or select **Find entrance on map** and use the search box above the map. Selecting a result fills the address and moves the map to the result. Confirm or adjust the entrance before saving. Local development can search through the rate-limited Photon demo without a key. Set `GEOAPIFY_API_KEY` in the API environment for production address suggestions. Manual addresses, map picks, and shared map links are also supported. You can add a location from **Schedule a visit**. If the pin stays unset, review the technician’s first-arrival suggestion in **Visits → Needs review**.
3. In **My visits**, the field employee opens the assignment, allows GPS, checks in, and can record when work starts. If GPS cannot verify the reading, they can record a reason for manager review. Checkout records a second location reading. Checklist answers and notes can be restored in the same browser tab if saving is interrupted.
4. The employee selects an outcome, adds work notes, records the confirming customer’s name or a reason confirmation was unavailable, and submits. Visit types can require a photo or a captured customer signature. Successful visits require the configured mandatory checklist answers. Record actual readings, including values outside the expected range. Those values appear in the review and exception report. Outcomes other than successful completion require a reason. A technician can suggest a follow-up action and due date for the manager to confirm. Photos accept JPEG, PNG, and WebP up to 5 MB each, with up to eight photos per visit. Photo and signature access follows the visit’s permissions.
5. In **Visits**, select **Needs review** to inspect the record and approve, reject, request a correction, or flag it for investigation. The employee sees the decision in **My visits**. A correction can be resubmitted with the existing GPS records. Approved visits are locked. An overdue reminder leaves the assignment open. If the employee did not arrive, select **Mark missed** after the visit window and grace period end. Rescheduling a missed visit creates a replacement and preserves the original history.

The application owner uses **Platform admin** to browse companies, accounts, directory records, and visit history across workspaces. Opening a customer workspace or its visit records writes an audit entry. Company owners and managers continue to use their own workspace views.

Use **Customers > Import customers** to download a CSV template, select a branch, and preview up to 100 customers. Resolve the listed row errors before confirming. Imports accept customer codes, categories, and site details. A customer code must be unique within the workspace. For rows without codes, the import checks for existing customer names in the selected branch.

Employee and branch codes can match records in another system. Assigned technicians can see the site’s on-site contact, arrival instructions, and operating hours, plus the branch dispatch contact. Mark a site inactive to stop new bookings and reschedules at that site. Use a work order or ticket reference on the visit to find it by that reference and include it in CSV exports.

Use **Add customer**, **Add location**, **Add employee**, or **Add visit type** beside the relevant field while scheduling. The new record is selected after saving and the visit draft stays open. Staff added from scheduling or reassignment belong to the visit’s branch. Branch-scoped accounts see records from their own branch. Visit types are shared within each organization.

The notification bell shows assignments, scheduling changes, submissions, and review decisions. The Visits and My visits pages fetch results in database pages. Reports export the entire filtered result, including records on later pages.

Open an approved visit and select **Service report** to print or save a customer PDF with the approved checklist, allowed photos, and acknowledgement. Open a completed visit and select **Schedule return visit** to book the original site and carry over the technician’s handoff. Both visit records link to one another.

External scheduled-report delivery, legal-preservation policy, and the remaining commercial-release requirements in [the PRD](prd.md) are later work. Subscription enforcement, owner billing cancellation/resumption, provider-backed Stripe checkout, signed Stripe payment-event reconciliation, provider invoice history, bounded payment retries, configurable failed-payment grace enforcement, platform seller-health metrics, controlled deletion with a seven-day confirmation window, visit actions, photo/document evidence, signatures, and provider-backed customer OTP delivery are available; offline GPS captures are visibly pending server validation, while in-app reminders, retention controls, scoped operational reports, scheduled CSV exports, and the visit map are available.

### Workflow review against the PRD

| Area | Current workflow | Remaining |
| --- | --- | --- |
| Company onboarding, accounts, branches | First-visit setup checklist, workspace and branch setup, shareable invitations, verified sign-in, branch-scoped access, branch dispatch contacts | Emailed invitations, company working hours, and multiple branch assignments per employee |
| Employees | Employee codes, branch, designation, contacts, invitations, access state, assigned visits and performance reports | Reporting-manager links and a dedicated employee history view |
| Customers and locations | Customer codes and categories, multi-site history, CSV preview, GPS coordinates, operating-hours guidance, inactive sites | Spreadsheet import and enforcement of structured booking hours |
| Visit types, scheduling, and calendar | Default priority and instructions, required or optional checks, yes/no, text and numeric readings, conditional questions, recurring visits, work order references, conflict checks | Per-question evidence, selection lists, and configurable arrival windows |
| Field visits and evidence | GPS and exceptions, separate work start, actual readings, photos, signatures, outcome reasons and follow-up requests | Full offline execution and synchronization, OTP acknowledgement |
| Review, exceptions, and follow-ups | Review queue, correction history, out-of-range flags, overdue reminders, dispatcher-confirmed missed visits, technician-to-manager handoff, and linked return visits | Staff assignment for follow-up tasks outside a visit |
| Reports, notifications, and platform | Approved service reports for print or PDF, category and exception filters, CSV, scoped visit map, scheduled CSV exports, in-app updates, cross-workspace admin audit | External scheduled delivery, notification preferences, billing and external delivery |
