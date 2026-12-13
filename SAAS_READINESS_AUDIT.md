# SaaS Readiness Audit

Status: release gate reviewed 2026-12-13. Local implementation checks pass; production release remains configuration-gated.

This audit is the release gate for FieldVisit. A module is not considered complete because its happy path works; it must also satisfy authorization, tenant isolation, validation, failure recovery, auditability, concurrency, and production-operation requirements.

## Current baseline

### Verification evidence (2026-12-13)

- `npm run check` passes for the web and server workspaces.
- `npm test` passes the PostgreSQL migration/runtime-role, authentication, tenant and branch isolation, invitations, recurring visits, conflicts, optimistic concurrency, checklist history, follow-ups, and technician-access integration coverage.
- `npm run build` passes for the production web and server bundles. Vite reports a non-blocking bundle-size warning for the main client chunk.
- `npm run test:browser --workspace @fieldvisit/server` passes the signed-in workflow covering settings, phone-sized technician execution, simulated GPS, offline work/photo replay, lost-response recovery, checkout, submission, approval, and technician route restrictions.

These checks use isolated local fixtures. They do not prove that a configured Supabase, payment, email, SMS, storage, or hosting account is ready.

- The TypeScript checks, server integration test, and production build currently pass.
- The implemented foundation covers authentication, workspace setup, branches, employee/customer/location directories, customer import, visit types, scheduling, recurring visits, technician execution, evidence, review, follow-ups, notifications, reports, permissions, and platform administration.
- Offline execution is being delivered incrementally: visit action capture, photo/document evidence, and signatures now persist per employee/device and replay after reconnect, with server authorization and version validation on replay. Offline GPS captures are explicitly classified as pending server validation rather than verified attendance. OTP behavior and full cross-application synchronization remain.
- Subscription state, trial handling, plan limits, backend enforcement, scheduled in-app automation, checklist evidence, OTP acknowledgement, evidence retention enforcement, workspace export, owner billing cancellation/resumption, provider-backed Stripe checkout, bounded provider retry orchestration, and configurable failed-payment grace enforcement are implemented. Signed idempotent Stripe payment-event reconciliation, auditable billing activity, provider invoice history with download links, and controlled organization deletion with exact-name confirmation and a seven-day waiting period are also implemented. External notification delivery and several advanced scheduling/checklist/employee/reporting capabilities are not implemented yet.

Passing checks do not equal commercial readiness. The current automated test coverage is concentrated in one server integration test and does not yet cover every PRD acceptance criterion or every browser failure path.

## Release-blocking gaps

### Organization and workspace

- Working days, working hours, and arrival grace periods are configurable and produce operational warnings. Owners can opt into automatic approval for eligible visits. In-app notification categories are configurable per workspace and reminder processing honors those preferences.
- Define and enforce organization/branch scope for every new module.
- Subscription state, backend operational restrictions, owner billing UI, cancellation/resumption, provider checkout, signed Stripe event reconciliation, billing activity history, provider invoices, bounded payment retries, configurable grace-period enforcement, and platform seller-health reporting are implemented.

### Employee and access management

- Reporting-manager relationships and a dedicated employee history/performance view are implemented; continue expanding the view with longer-range trends and export as needed.
- Multiple authorized branch assignments are now supported through a separate access table without changing historical visit branch data.
- Invitation expiry, resend, acceptance, cancellation, and durable lifecycle events are implemented. The current delivery channel is explicitly manual link sharing; add provider-backed email delivery and delivery-failure/retry tracking for commercial onboarding.
- Employee status changes do not rewrite history; scheduled visits now surface an immediate reassignment warning when their primary employee is inactive.

### Customers and locations

- Customer profiles expose visit history, and the verified browser flow now carries a technician follow-up request through manager creation and linked return-visit assignment.
- Add configurable customer categories and structured address fields where required.
- Customer site hours are parsed in common `Mon-Fri 09:00-17:00` form and produce non-blocking warnings during scheduling and rescheduling; unstructured text remains informational.
- Import results are durable and reviewable, including preview, completed, failed, counts, branch, timestamp, and row-level errors.

### Workflow and checklists

- Single-select, multi-select, and date checklist question types are implemented with server-side option/date validation, and checklist questions can require photo or document evidence at submission time. Conditional sections support Yes/No, single-select, and multi-select answers with server-side validation and runtime visibility.
- Per-question photo/document evidence is enforced against uploaded visit evidence and explained in the checklist editor and execution UI.
- Store an immutable workflow/checklist version for every visit and preserve historical answers.
- Validate checklist payloads server-side against the visit snapshot, not only in the browser.

### Scheduling and operations

- Working-hours and early/late arrival warnings leave dispatch and check-in available. Bulk reassignment and multi-employee visits support branch authorization, conflict validation, reminders, and audit events. Manager date suggestions require employee acceptance before changing the visit.
- Employee rescheduling requests, manager approval/rejection, and manager suggestions are implemented with future-time and conflict validation, reminder refresh, notifications, version increments, and activity history.
- Durable scheduled reminders support in-app delivery and delivery history. Overdue reminders respect the grace period and leave the assignment open for check-in. Dispatch confirms missed visits. Scheduled assignments surface inactive-primary- or co-assignee reassignment warnings, including future recurring instances.

### Visit acknowledgement and evidence

- OTP acknowledgement is implemented as a separate verified method with hashed six-digit challenges, ten-minute expiry, five-attempt lockout, explicit verification state, audit events, submission enforcement, and optional Twilio SMS delivery. Manual handoff remains available when no provider is configured; add provider delivery integration tests and fallback monitoring.
- Acknowledgement verification state, expiry, retry limits, and refusal/unavailable reasons are now represented independently from signatures and free-text names.
- Evidence records now include a server-computed SHA-256 digest and capture timestamp for photos, signatures, and document attachments; configurable retention cleanup remains enforced for terminal visits.

### Billing, privacy, and retention

- Plans, trials, plan limits, backend restrictions, payment-confirmed checkout, signed provider events, invoice history, bounded payment retries, and configurable grace periods are implemented. Paid workspaces use Stripe confirmation for cancellation or resumption. The billing portal lets owners manage an existing paid subscription, and configured Stripe price IDs map provider plan changes back to FieldVisit.
- Keep subscription restrictions enforced at the backend boundary; the platform admin controls are currently available through the platform workspace UI and API.
- Organization-configured evidence retention is enforced by a scheduled, terminal-visit-only cleanup job with an automation activity record. Owner-managed, tenant-scoped evidence preservation holds prevent cleanup for legally or contractually preserved visits, and placement/release are audited. Owner-only workspace export and a reversible, audited deletion-request workflow are implemented. Controlled deletion execution requires exact organization-name confirmation and a seven-day waiting period.

### Reporting and administration

- Map-based operational reporting is implemented in Reports with authorized, status-colored visit locations and click-through to visit details; GPS coordinates are redacted when the user lacks the visit-GPS field permission.
- Durable scheduled CSV report jobs, export history, background generation, and authorized downloads are implemented; add external email/storage delivery where required.
- Dedicated employee performance/history views, platform seller-health metrics, and report filter scope checks are implemented; continue expanding longer-range trends and external delivery as needed.
- Review platform-admin access logging and evidence access for least privilege.

## Foundation hardening required before calling existing modules complete

### Release verification by workflow

| PRD acceptance area | Evidence in the repository | Release verification still needed |
| --- | --- | --- |
| Organization, employee and customer setup | Server integration covers independent organizations, branch isolation, invitations, employee access, locations and customer import. | Signed-in owner and employee walkthrough, including invitation delivery and activation with the release configuration. |
| Visit management and review | Integration covers scheduling, including co-assignee conflicts, rescheduling, cancellation, GPS exceptions, review, corrections, and follow-up closure. The signed-in browser test previews and saves an out-of-hours recurring series, submits a technician visit, and approves it as owner. | Signed-in browser checks for rescheduling and the follow-up handoff. |
| Mobile operations and reliability | The signed-in browser test uses a phone-sized viewport and simulated GPS. It verifies offline work-start and photo replay, assignment refresh, recovery without duplicate evidence after a lost response, discarding a rejected file, checkout, and technician route restrictions. | Physical-device checks for permission denial, camera capture, and app restart. |
| Reports, privacy and subscription controls | Integration covers report scope, scheduled export, retention, and restricted operational access. It also executes confirmed deletion in a disposable tenant with report exports, notifications, a linked account, and a platform access entry, then verifies another tenant still works. | Verify report delivery and payment-provider lifecycle with release accounts. |

The deployment readiness endpoint verifies the shared migration markers and checks tenant isolation under the runtime role. A read-only check of the Supabase database configured in this workspace confirmed the restricted role and visit row-level security. It found 21 pending migration markers, from `202612010003_subscriptions.sql` through `202612010023_workspace_deletion_grants.sql`. Confirm the intended staging or production target before applying that chain.

Stripe secrets and price IDs, Resend credentials, and Twilio credentials are absent from the local API environment. Provider lifecycle tests use local fixtures. Staging verification still needs configured provider credentials, price mappings, webhook delivery, and the Stripe portal configuration.

- Add acceptance tests for every PRD section 27 criterion, including browser-level offline queue and reconnect scenarios.
- Add negative tests for unauthorized roles, branch isolation, cross-tenant IDs, inactive users/sites, duplicate submissions, stale versions, and invalid evidence.
- Verify all important state transitions create complete audit records with actor, previous value, new value, timestamp, and reason.
- Replace JSON-only state where querying, retention, uniqueness, or audit requirements need durable relational records.
- Add production observability for background work, notification delivery, photo storage failures, and failed imports.
- Add deployment checks for migrations, runtime database permissions, secure cookies, origin configuration, and secrets.

## Release gate and ownership

The following items are the only known blockers that cannot be resolved from this repository alone:

| Gate | State | Required owner/action |
| --- | --- | --- |
| Supabase target, migration chain, restricted runtime role | Code and local migration checks pass; production target is unconfirmed | Release operator selects staging/production, applies pending migrations in order, runs `GET /api/ready`, and records the target project. |
| Supabase Auth and Google OAuth | Configuration required | Auth administrator sets `APP_ORIGIN`, redirect URLs, email templates/SMTP, and Google client credentials; verify sign-in and recovery with release accounts. |
| Email delivery | Manual invitation-link sharing remains the safe fallback; provider-backed invitation delivery is not implemented | Product owner chooses whether manual handoff is acceptable for pilot. For commercial onboarding, implement/select an email provider and add delivery/retry monitoring before launch. |
| Stripe billing | Local lifecycle/reconciliation code and fixtures pass; live credentials and price IDs are absent | Billing owner supplies live/test `STRIPE_SECRET_KEY`, webhook secret, six price IDs, portal configuration, and webhook endpoint; verify checkout, renewal, payment failure, cancellation, and resumption. |
| Twilio customer OTP | Manual handoff is supported; provider delivery is optional and unverified against a live account | Operations owner supplies Twilio credentials and sender number if OTP SMS is required; verify delivery, expiry, lockout, and fallback monitoring. |
| Hosting and operations | Build is ready; deployment authority is absent | Release operator configures HTTPS, `APP_ORIGIN`, `TRUST_PROXY`, secure cookies, database TLS, backups, log/alert collection, and a scheduled worker for background jobs. |
| External scheduled-report delivery and legal preservation | Deliberately out of current scope | Product owner explicitly accepts the in-app/download-only report workflow and current controlled deletion policy, or schedules the follow-on work before serving regulated customers. |

No production credentials are present in the repository or local environment. Do not unblock these gates by committing secrets.

## Implementation order

1. Finish foundation hardening and acceptance-test coverage.
2. Implement billing/subscription primitives and enforcement.
3. Implement retention, deletion, and privacy controls.
4. Implement scheduled automation and notification delivery.
5. Implement OTP delivery hardening and provider integration.
6. Implement advanced scheduling and employee management.
7. Implement checklist/evidence enhancements beyond photo/document evidence.
8. Implement reporting and operational map views.
9. Implement the full offline synchronization layer across the application.

Each module must include its schema migration, API, authorization, UI, audit events, failure paths, and automated tests before the next module starts.
