# FieldVisit product workflow progress

Last updated: 2026-12-13

## Current goal

Complete and verify the operational product workflow first. Stripe, Twilio, external email, and external report delivery are intentionally out of scope until the core workflow is finished.

## Verified

- Workspace setup, invitations, tenant and branch isolation.
- Customers, locations, customer visit history, employee history, and imports.
- Visit types/checklists, scheduling, recurring visits, conflicts, reassignment, rescheduling, and missed/cancelled handling.
- Technician GPS exceptions, offline work/photo replay, checkout, evidence, acknowledgement, submission, correction, review, and approval.
- Follow-up requests, manager follow-ups, linked return visits, and report/map scope.
- Configurable in-app notification categories for assignment, review, reschedule, reminder, and follow-up events; preferences are tenant-scoped and enforced by inbox delivery and reminder processing.
- Conditional checklist sections for Yes/No, single-select, and multi-select answers, including validation and technician visibility; checklist tests cover persisted conditions.
- Evidence metadata now records a server-side SHA-256 digest and client capture timestamp for each photo, signature, and document upload, including replayed uploads.
- Owner-managed, tenant-scoped evidence preservation holds prevent automated retention cleanup for legally or contractually preserved visits; placement and release are audited.
- `npm run check`, `npm test`, `npm run build`, browser workflow, and SBOM pass locally (latest check/build/browser run completed after the notification, checklist, evidence, and preservation-hold changes).

## Product-only work queue

1. [done] Add actionable warnings for customer-site operating hours during initial scheduling and rescheduling. Common formats such as `Mon-Fri 09:00-17:00` are recognized; the warning does not block dispatch.
2. [done] Flag scheduled assignments for reassignment when the primary employee is inactive. The manager visit list derives this warning from current employee status, so it appears immediately without rewriting visit history.
3. [done] Make customer import results durable and reviewable, including failed rows. Added migration, tenant-scoped API history, UI history, deletion cleanup, and integration assertions.
4. [done] Browser coverage now exercises technician reschedule request and manager rejection, follow-up handoff, manager creation, linked return-visit scheduling, and assigned follow-up state. Review exceptions remain covered by the server integration path.
5. [done] Reconcile the product-only workflow status in `WORKFLOW.md` and `SAAS_READINESS_AUDIT.md` after verification.
6. [done] Configurable notifications, advanced conditional checklist rules, evidence metadata, and legal-preservation holds are complete. Do not expand into provider integrations or offline synchronization.

## Explicitly deferred

- Stripe billing and payment-provider lifecycle.
- Twilio OTP delivery; secure manual acknowledgement handoff remains available.
- Provider-backed invitation email and external scheduled-report delivery.
- Advanced offline synchronization outside technician actions/evidence.

## Continuation rule

On the next session, read this file first, inspect `git status`, and continue with the first unfinished product-only queue item. Preserve existing uncommitted user changes.

## Production-quality audit progress (2026-12-13)

- Shared forms now use the Zod mini entrypoint for required-field validation and derive required indicators from the same validation rule set; raw privacy and technician action forms were consolidated into the shared Form boundary.
- Added a React error boundary with a recoverable reload screen.
- Background workers now prevent overlapping runs and the API has graceful SIGTERM/SIGINT shutdown with database-pool cleanup.
- Provider webhook payload handling no longer uses explicit `any` in application source.
- Verified with `npm run check`, `npm test --workspace @fieldvisit/server`, `npm run build`, `npm run test:browser --workspace @fieldvisit/server`, `npm audit --omit=dev`, live health/readiness checks, and `git diff --check`.
