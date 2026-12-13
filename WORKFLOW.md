# FieldVisit Operating Workflow

This is the canonical workflow for FieldVisit. Product decisions, API routes, UI screens, database changes, notifications, and tests should map to this document.

## 1. The complete business flow

```text
Workspace setup
  -> People and permissions
  -> Customers and locations
  -> Visit type and checklist
  -> Schedule and assign
  -> Technician executes visit
  -> Manager reviews result
  -> Follow-up or approval
  -> Reports and customer history
```

Every visit must move through this flow in order. A user may only perform actions allowed by their role, branch scope, and the visit's current status.

## 2. Who does what

| Stage | Primary owner | Result |
| --- | --- | --- |
| Workspace setup | Owner/Admin | Organization, branches, policies, and access are ready |
| People and permissions | Owner/Admin | Employees and managers have valid access |
| Customers and locations | Manager/Admin | Customer and site data is usable for booking |
| Visit configuration | Manager/Admin | Visit type, checklist, evidence, and approval rules are defined |
| Schedule and assign | Manager/Admin | A valid visit is assigned to an active authorized employee |
| Execute visit | Field employee | Arrival, work, evidence, acknowledgement, and outcome are recorded |
| Review result | Manager/Admin | Submission is approved, rejected, corrected, or investigated |
| Follow-up | Manager/Admin, then employee | Remaining work has an owner and due date |
| Reporting | Authorized reporting user/manager/admin | Operational and customer history reflects the final result |

## 3. Visit lifecycle

### Planning states

`Draft -> Scheduled -> Assigned`

- `Draft`: incomplete record; not visible as an actionable assignment.
- `Scheduled`: valid customer, location, visit type, time, and branch are present.
- `Assigned`: an active authorized employee is assigned and can receive the visit.

### Execution states

`Assigned -> En route -> Checked in -> In progress -> Submitted`

- `En route` is optional UI information and must not be treated as proof of arrival.
- `Checked in` requires a server-validated location result or an explicit exception state.
- `In progress` begins only after the employee records work start.
- `Submitted` is immutable from ordinary employee operations.

### Review states

`Submitted -> Pending review -> Approved`

`Pending review -> Correction requested -> Submitted`

`Pending review -> Rejected`

`Pending review -> Investigating`

- `Approved` locks the operational record.
- `Correction requested` must include instructions and notify the employee.
- `Rejected` must include a reason.
- `Investigating` is used for location, evidence, or integrity exceptions.

### Alternative outcomes

From an assigned or executing visit, the system may record:

- `Missed`: an authorized dispatcher records this outcome after the visit window and configured grace period end without check-in. An overdue reminder leaves the assignment open so a technician can still check in.
- `Cancelled`: an authorized user cancelled it with a reason.
- `Incomplete`: work could not be completed; it must not count as successful.
- `Follow-up required`: the visit is recorded and a follow-up task or return visit is created.

Missed and cancelled are different outcomes. A cancelled visit must never count as missed; an incomplete visit must never count as successful.

## 4. Required checks at each handoff

### Before scheduling

- Customer and location are active.
- Location has a usable address and coordinates, or is explicitly flagged for review.
- Visit type and checklist exist.
- Branch and employee are in the manager's authorized scope.
- Employee is active and available for the selected time.
- Conflicts and working-hours violations are shown before confirmation.

### When rescheduling

- Suggested appointment times are entered in the workspace timezone.
- A manager decision is recorded once. Approval changes the visit time and refreshes reminders. A suggestion waits for the technician to respond.
- Working-hours warnings are recorded with the manager decision. Dispatch can still approve or suggest the time.

### Before check-in

- The assignment still belongs to the employee.
- The visit is not cancelled, missed, approved, or replaced by a reschedule.
- Location permission and GPS reading are available when required.
- The server records device time, server time, coordinates, accuracy, distance, and verification result.
- The server flags live check-ins outside the configured early arrival allowance or late grace period. The technician can continue the visit. Offline captures retain their pending-validation status.

### Before submission

- Required checklist items are complete using the visit's saved checklist version.
- Required photos, attachments, readings, and acknowledgement are present.
- Non-success outcomes have a reason.
- Follow-up suggestions have an action and due date when applicable.
- Duplicate submission is rejected safely.

### Before approval

- The reviewer is authorized for the visit's organization and branch.
- The submission has an auditable activity history.
- Exceptions and out-of-range readings are visible.
- Approval, rejection, correction, or investigation includes the actor, timestamp, and reason where required.
- Manager review is the default. An owner can enable automatic approval for a successful visit with verified live check-in and checkout, recorded work start, customer confirmation, and all mandatory evidence and checks. Arrival flags, checklist exceptions, follow-up requests, site-pin reviews, corrections, and linked return visits stay with a manager.

## 5. System-of-record rules

Dispatch can schedule a return appointment from an open follow-up. The follow-up shows the return visit's assignee and progress. Rebooking a missed or cancelled return visit carries the work forward. The follow-up closes when a manager approves a successful return, with a completion event on the original visit.

- The server is authoritative for permissions, visit status, scheduling, GPS verification, timestamps, and approval.
- The browser/mobile client is responsible for collecting input and showing the current server state.
- Every organization-owned record must be tenant-scoped.
- Branch restrictions apply consistently to lists, direct IDs, reports, exports, and notifications.
- A visit keeps the checklist/workflow version used when it was assigned.
- History is append-only for important transitions; corrections create new activity rather than silently overwriting prior work.
- Offline records, when implemented, must be marked as pending synchronization until server validation succeeds.
- A queued photo or document uses the same upload ID on retry. Failed files stay on the device with a retry or discard action. Queued submission waits until the visit's evidence is synchronized or the technician discards the failed file.

## 6. Pending implementation gates

The flow is considered commercially complete only when these gates are implemented and tested:

1. Organization policies: working hours, grace periods, approval, notifications, retention, and subscription state.
2. Access lifecycle: invitations, expiry/resend/cancel, manager relationships, employee status transitions, and branch assignments.
3. Scheduling controls: arrival windows, bulk/multi-employee assignment, rescheduling approval, and overdue reminders. Employee reschedule requests, manager approve/reject, manager date suggestions with explicit employee accept/reject, bulk reassignment, and multi-employee co-assignment are implemented. Scheduled assignments surface inactive primary/co-assignee reassignment warnings. Overdue reminders respect the grace period and leave the missed decision with dispatch.
4. Execution reliability: offline capture/synchronization, durable evidence retry, and provider-backed OTP delivery. Visit actions, photo/document evidence, and signatures persist per employee/device and replay after reconnect with server authorization/version validation; offline GPS captures are explicitly pending validation, and OTP can use the configured SMS provider or secure manual handoff.
5. Review and follow-up: complete audit events, correction history, assigned follow-up tasks, linked return visits, and in-app notification delivery history. The verified browser workflow covers technician follow-up handoff, manager creation, and linked return-visit assignment.
6. Commercial controls: billing, subscription enforcement, retention enforcement, export, and deletion workflows. Owner billing cancellation/resumption, provider-backed Stripe checkout, signed idempotent Stripe event reconciliation, auditable billing activity, provider invoice history, bounded provider retry orchestration, configurable failed-payment grace enforcement, owner-only export, reversible deletion requests, controlled deletion execution with a seven-day confirmation window, and owner-managed evidence preservation holds are implemented.
7. Operational reporting: employee history, map reporting, scheduled exports, and consistent scope filtering. Employee history, scoped map reporting, durable scheduled CSV exports, and platform seller-health metrics are implemented; external delivery remains.

Each gate must include the database migration, API authorization, UI, failure path, audit event, and automated tests before it is marked complete.

## 7. Definition of done for a workflow change

A workflow change is done only when:

- the business rule is written here or in the PRD;
- the server validates the rule;
- the UI explains the next action and any failure;
- unauthorized and stale requests are rejected;
- the activity history records the important transition;
- tenant and branch isolation tests exist;
- the happy path and failure paths are covered;
- the change is reflected in customer history and reports where applicable.

