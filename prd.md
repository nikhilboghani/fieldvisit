# FieldVisit
## Complete Product Requirements & Business Workflow Specification

**Document Type:** Product Requirements Document (PRD)  
**Product:** FieldVisit  
**Category:** B2B SaaS – Field Operations & Visit Verification  
**Initial Market:** India  
**Initial Customer Segment:** Field-service and maintenance businesses  
**Product Stage:** Commercially Ready V1  
**Document Purpose:** Define the complete product functionality, workflows, business rules, operational behaviour and future expansion scope.

---

# 1. Product Overview

## 1.1 Product Vision

FieldVisit is a field operations management platform that enables businesses to manage, assign, verify and monitor customer visits performed by their field employees.

The platform provides a centralized environment where businesses can manage their field workforce, maintain customer locations, schedule service visits, verify employee arrivals, collect work evidence, record customer acknowledgements and analyze operational performance.

The product must provide visibility into what happens outside the office.

It should answer five important questions:

1. Was the assigned employee present at the customer's location?
2. Did the employee perform the assigned work?
3. Is there sufficient evidence of the completed work?
4. What was the final outcome of the visit?
5. Does the business need to take any further action?

## 1.2 Product Positioning

**FieldVisit – Know Every Visit. Verify Every Job.**

FieldVisit is not intended to be just an employee attendance application or GPS tracking tool.

It is a complete field visit verification and operations management platform.

Its primary value is to connect visit assignment, physical presence, work execution, evidence collection and operational reporting into one continuous workflow.

## 1.3 Target Customers

Initial target industries:

- AC installation and maintenance companies.
- Pest control businesses.
- Electrical maintenance companies.
- Industrial equipment servicing companies.
- Facility management businesses.
- Commercial cleaning service providers.
- Plumbing and technical maintenance companies.
- Property inspection businesses.

Initial customer profile:

- 5–40 field employees.
- One or multiple managers.
- One or multiple operating branches.
- Multiple customer locations.
- Daily or recurring customer visits.
- Currently using WhatsApp, Excel, phone calls or basic software to coordinate employees.

## 1.4 Product Applications

FieldVisit consists of two primary applications.

**A. Web Application**

Used by:
- Business owners.
- Company administrators.
- Operations managers.
- Supervisors.
- Authorized reporting users.

**B. Mobile Application**

Used by:
- Field technicians.
- Field employees.
- Service representatives.

Both applications must work together as one integrated business system.

---

# 2. Product Scope and Release Philosophy

FieldVisit V1 must be a commercially usable product, not a demonstration or throwaway MVP.

The first release must support the complete operational lifecycle of the initial target customer.

A company should be able to independently:

1. Register and configure its organization.
2. Add employees and managers.
3. Register customers and customer locations.
4. Configure visit types and work requirements.
5. Assign and schedule visits.
6. Allow employees to perform assigned visits.
7. Verify check-in and check-out.
8. Collect work evidence.
9. Obtain customer acknowledgement.
10. Handle incomplete, missed and disputed visits.
11. Review and approve completed work.
12. Manage follow-ups and rescheduling.
13. Generate operational reports.
14. Manage company settings and subscription.

No critical operational workflow should depend on the product owner manually changing records.

Advanced capabilities such as route optimization, continuous GPS tracking, payroll and complex third-party integrations are outside the initial release.

---

# 3. User Roles and Responsibilities

## 3.1 Platform Super Administrator

The platform owner manages the overall FieldVisit SaaS platform.

Responsibilities:

- View registered organizations.
- Activate or suspend organizations.
- Manage subscription plans.
- Monitor subscription status.
- View platform usage.
- Manage platform-wide configuration.
- Handle customer support requests.
- Review platform-level operational issues.
- Manage plan limits and feature availability.

The platform administrator should not automatically have unrestricted access to private customer evidence or employee location histories.

Any exceptional access must be authorized and recorded.

## 3.2 Company Owner / Administrator

The company administrator has control over the company's FieldVisit workspace.

Responsibilities:

- Manage company information.
- Configure business settings.
- Add employees.
- Create manager accounts.
- Manage branches.
- Add customers.
- Configure visit types.
- Assign visits.
- View all company visits.
- Review completed visits.
- View reports.
- Manage subscription and billing.
- Configure permissions.

## 3.3 Operations Manager

The operations manager manages day-to-day field operations.

Responsibilities:

- View assigned teams.
- Create and assign visits.
- Reschedule visits.
- Monitor visit progress.
- Review completed visits.
- Handle missed visits.
- Handle exceptions.
- Request additional information.
- Manage customer follow-ups.
- Generate team reports.

Managers should only access employees, branches and records within their authorized scope.

## 3.4 Field Employee

Field employees use the mobile application.

Responsibilities:

- View assigned visits.
- View customer information.
- Navigate to customer locations.
- Check in at customer locations.
- Perform assigned work.
- Complete checklists.
- Capture photographs.
- Record notes.
- Obtain customer acknowledgement.
- Submit visit outcomes.
- Check out.
- View their visit history.
- Respond to manager requests.

Employees cannot modify approved visit records.

## 3.5 Reporting User

An optional read-only role.

Permissions:

- View authorized dashboards.
- View visit reports.
- View employee performance.
- View approved evidence.
- Export permitted reports.

This user cannot create, modify or approve operational records.

---

# 4. Organization Management

## 4.1 Company Registration

A business must be able to create its own FieldVisit account.

Registration information:

- Company name.
- Business email.
- Contact number.
- Owner name.
- Business address.
- Industry.
- Country.
- Time zone.
- Password.

The company must verify its email or phone number before accessing protected workspace functionality.

## 4.2 Organization Workspace

After registration, the system creates an independent company workspace.

Each company has its own:

- Employees.
- Managers.
- Branches.
- Customers.
- Customer locations.
- Visits.
- Workflows.
- Reports.
- Settings.
- Subscription.

Data belonging to one organization must never be accessible to another organization.

## 4.3 Company Settings

The administrator can configure:

- Company logo.
- Company name.
- Business contact details.
- Default working days.
- Working hours.
- Time zone.
- Date and time preferences.
- Default visit duration.
- Default check-in radius.
- Default grace period.
- Default visit approval policy.
- Notification preferences.
- Evidence retention settings.

Company settings must have sensible defaults so that a newly registered company can start using the application without extensive configuration.

## 4.4 Branch Management

Businesses operating across multiple locations can create branches.

Each branch contains:

- Branch name.
- Branch code.
- Address.
- Contact person.
- Branch manager.
- Working hours.
- Assigned employees.
- Associated customers.

Business rules:

- Employees can belong to one primary branch.
- Authorized employees can be assigned to multiple branches.
- Customers can be associated with a branch.
- Visits can be filtered by branch.
- Managers can be restricted to their assigned branches.
- Transferring an employee between branches must not change their historical visit records.

---

# 5. Employee Management

## 5.1 Employee Creation

Administrators can create employees manually or invite them.

Required information:

- Full name.
- Employee ID.
- Phone number.
- Email.
- Branch.
- Reporting manager.
- Designation.
- Employment status.

Optional information:

- Profile photograph.
- Address.
- Joining date.
- Emergency contact.
- Internal notes.

## 5.2 Employee Invitation

The administrator can invite an employee using an invitation link or supported communication channel.

Invitation lifecycle:

1. Administrator creates employee record.
2. System sends an invitation.
3. Employee opens invitation.
4. Employee verifies identity.
5. Employee sets login credentials.
6. Employee installs or opens the mobile application.
7. Employee logs in.
8. Employee becomes active.

The system must support invitation expiration and resending.

## 5.3 Employee Status

Supported statuses:

- Invited.
- Active.
- Inactive.
- Suspended.
- Deactivated.

Business rules:

- Inactive employees cannot receive new assignments.
- Existing assignments must be reassigned or explicitly retained for historical reference.
- Deactivated employee history must remain available to authorized administrators.
- Suspending an employee must immediately restrict new mobile operations.
- Employee reactivation must restore permitted access without duplicating historical records.

## 5.4 Employee Profile

The employee profile should show:

- Personal information.
- Employment information.
- Assigned manager.
- Assigned branch.
- Current account status.
- Current day's visits.
- Completed visits.
- Missed visits.
- Historical performance.
- Visit activity history.

---

# 6. Customer Management

Customer management is a core part of FieldVisit.

The product must provide a centralized customer database.

## 6.1 Customer Registration

Customer fields:

- Customer name.
- Customer code.
- Contact person.
- Phone number.
- Email.
- Customer category.
- Address.
- City.
- State.
- Postal code.
- Branch association.
- Assigned manager.
- Customer status.
- Internal notes.

Customer categories should be configurable by the organization.

Examples:

- Residential.
- Commercial.
- Industrial.
- Dealer.
- Distributor.
- Corporate.
- Other.

## 6.2 Multiple Customer Locations

A single customer may have multiple physical locations.

Example:

ABC Industries may have:

- Ahmedabad office.
- Sanand factory.
- Vadodara warehouse.

Each location must be independently manageable.

Each location should have:

- Location name.
- Address.
- Latitude and longitude.
- Contact person.
- Contact number.
- Geofence radius.
- Access instructions.
- Operating hours.
- Location status.

A visit must be assigned to a specific customer location, not merely to the customer record.

## 6.3 Customer Import

Administrators should be able to import customers using Excel or CSV files.

The import workflow must include:

1. Download sample template.
2. Upload file.
3. Map or validate columns.
4. Validate mandatory fields.
5. Identify duplicate customer codes.
6. Identify invalid phone numbers and addresses.
7. Preview records.
8. Confirm import.
9. Display successful and failed records.

The system must not silently skip invalid records.

## 6.4 Customer History

Every customer profile should contain a timeline of:

- Scheduled visits.
- Completed visits.
- Missed visits.
- Cancelled visits.
- Employee assignments.
- Work performed.
- Photographs.
- Checklists.
- Customer acknowledgements.
- Issues reported.
- Follow-up commitments.

Only authorized users can access this information.

---

# 7. Visit Type and Workflow Configuration

This module allows businesses to define what different types of field visits involve.

It is important because a routine AC maintenance visit should not have the same requirements as a pest control inspection.

## 7.1 Visit Types

Administrators can create visit types.

Examples:

- Installation.
- Preventive maintenance.
- Repair.
- Inspection.
- Emergency service.
- Routine service.
- Site survey.
- Follow-up visit.

Each visit type has:

- Name.
- Description.
- Expected duration.
- Default priority.
- Required checklist.
- Required photographs.
- Customer acknowledgement requirement.
- Manager approval requirement.
- Default visit instructions.

## 7.2 Configurable Checklists

Administrators can create reusable checklists for each visit type.

Supported question types:

- Yes / No.
- Single selection.
- Multiple selection.
- Text answer.
- Numeric value.
- Date.
- Photograph.
- Required attachment.

Each checklist item can be configured as:

- Mandatory.
- Optional.
- Conditional.

Example: If an employee selects "Equipment damaged", the system may require a photograph and a description.

## 7.3 Checklist Business Rules

- Mandatory questions must be completed before submission.
- Conditional questions appear when their conditions are met.
- Employees cannot silently skip required items.
- Managers can request corrections.
- Previously submitted answers must remain available in the visit history.
- Changes to a workflow template should not rewrite completed historical visits.

Every visit must retain the version of its checklist that was applicable when it was assigned.

---

# 8. Visit Scheduling and Assignment

## 8.1 Visit Creation

Managers and authorized administrators can create visits.

Required information:

- Customer.
- Customer location.
- Visit type.
- Assigned employee.
- Scheduled date.
- Expected arrival time.
- Priority.
- Visit instructions.

Optional information:

- Expected duration.
- Internal notes.
- Required evidence.
- Checklist override, where permitted.
- Follow-up reference.
- Additional assigned employees.

## 8.2 Assignment Types

The system must support:

1. Individual visit assignment.
2. Multiple visits assigned to one employee.
3. Multiple employees assigned to one visit.
4. Bulk visit assignment.
5. Recurring visit scheduling.
6. Visit reassignment.

## 8.3 Scheduling Rules

- Visits cannot be assigned to inactive employees.
- Managers must have permission to assign visits to the selected employee.
- Scheduling conflicts should be highlighted.
- Visits scheduled outside employee working hours should generate a warning.
- Overlapping visits must require explicit manager confirmation or rescheduling.
- Cancelled visits must not count as completed or missed.
- Reassignment must preserve previous assignment history.
- Employees must receive notifications when assignments change.

## 8.4 Recurring Visits

Managers should be able to create recurring schedules.

Examples:

- Every Monday.
- Every 15 days.
- First working day of every month.
- Every three months.

The system should allow:

- Start date.
- End date.
- Frequency.
- Assigned employee.
- Customer location.
- Visit type.
- Preferred time.

If an employee becomes inactive, future recurring visits must be flagged for reassignment.

## 8.5 Visit Rescheduling

Employees may request rescheduling when allowed by company policy.

Managers can:

- Approve.
- Reject.
- Suggest a new date.
- Reassign the visit.

Every rescheduling action must record the previous schedule, new schedule, actor, timestamp and reason.

---

# 9. Employee Mobile Application

The mobile application must be designed around the employee's daily workflow.

The employee should not need to navigate complicated administrative menus.

## 9.1 Mobile Home Screen

The home screen should show:

- Greeting and employee information.
- Current work status.
- Today's scheduled visits.
- Completed visits.
- Upcoming visits.
- Overdue visits.
- Pending follow-ups.
- Offline synchronization status.
- Important notifications.

Employees should be able to access the next assigned visit directly.

## 9.2 Daily Visit List

Every assigned visit should display:

- Customer name.
- Customer location.
- Scheduled time.
- Visit type.
- Priority.
- Visit status.
- Navigation option.

Employees can filter visits by:

- Today.
- Upcoming.
- Completed.
- Missed.
- Rescheduled.

Employees cannot remove assigned visits from their schedule.

## 9.3 Visit Details

Before reaching the customer, employees should be able to view:

- Customer details.
- Customer contact information.
- Complete address.
- Location map.
- Visit instructions.
- Required checklist.
- Required photographs.
- Expected arrival time.
- Previous authorized customer history.

Employees should be able to call the customer and open navigation using supported mobile applications.

---

# 10. GPS Verification and Geofence Rules

Location verification is one of FieldVisit's primary product capabilities.

## 10.1 Location Verification

When an employee attempts to check in, the application captures:

- Latitude.
- Longitude.
- GPS accuracy.
- Device timestamp.
- Server timestamp.
- Distance from the registered customer location.
- Location permission status.
- Available location integrity signals.

The backend independently determines the verification result.

## 10.2 Geofence Radius

Each customer location should have a configurable geofence radius.

Example:

- Small office: 50 metres.
- Commercial building: 100 metres.
- Industrial facility: 200 metres.

These are configurable examples, not fixed rules.

The administrator can define:

- Organization default radius.
- Customer-specific radius.
- Location-specific radius.

## 10.3 Check-in Rules

A check-in can produce these outcomes:

**Verified**

The employee is within the configured radius and location accuracy satisfies the organization's policy.

**Outside permitted radius**

The employee is outside the allowed area.

The application should prevent ordinary verified check-in and allow an exception request where company policy permits.

**Inaccurate GPS**

The location accuracy is insufficient.

The employee is asked to retry.

**Location unavailable**

The employee must enable the required location permission or submit an authorized exception request.

**Potentially manipulated location**

The system detects available mock-location or other integrity signals.

The check-in must be flagged for manager review.

## 10.4 Exception Check-in

Real-world locations sometimes have GPS inaccuracies.

The system should support a controlled exception workflow.

Example:

An employee reaches an industrial facility, but GPS places the device 250 metres outside the registered geofence.

The employee can:

1. Request an exception.
2. Provide a reason.
3. Capture a photograph if required.
4. Submit the request.
5. Continue only according to the configured company policy.

A manager can approve or reject the request.

An exception must never silently become a verified check-in.

## 10.5 Check-in Time Rules

The organization can configure:

- Early check-in allowance.
- Late arrival grace period.
- Maximum acceptable GPS accuracy.
- Minimum retry interval.
- Exception approval requirement.

The system should distinguish between:

- On-time arrival.
- Early arrival.
- Late arrival.
- Location exception.
- Unverified arrival.

## 10.6 Checkout Verification

At checkout, the application captures the employee's current location and timestamp.

The system should record whether checkout occurred at the customer location.

Leaving the location before completing required work should not automatically mark the visit complete.

---

# 11. Visit Execution and Work Evidence

After successful check-in, the employee enters the visit execution workflow.

## 11.1 Work Start

The employee starts the assigned work.

The system records the work start timestamp.

A visit can have a distinct arrival time and work start time.

This distinction is useful when an employee arrives at a site but must wait for access or customer availability.

## 11.2 Work Checklist

The employee completes the checklist associated with the visit type.

The checklist must support:

- Mandatory items.
- Optional items.
- Conditional questions.
- Notes.
- Numeric readings.
- Photographs.
- Attachments.

The employee must be able to save incomplete progress.

## 11.3 Photograph Evidence

Employees can capture:

- Before-work photographs.
- After-work photographs.
- Equipment photographs.
- Site photographs.
- Damage photographs.
- Other supporting evidence.

Every photograph should be associated with its visit.

Evidence metadata should distinguish:

- Captured through the in-app camera.
- Selected from the device gallery.
- Uploaded as a document.

The system should record available capture and upload information.

## 11.4 Work Notes

Employees can record:

- Work performed.
- Problems identified.
- Parts requiring replacement.
- Customer observations.
- Additional work required.
- Recommendations.

## 11.5 Customer Acknowledgement

The employee should be able to collect customer acknowledgement after completing the work.

Supported options:

- Digital signature.
- OTP verification.
- Acknowledgement with customer name and confirmation.

The organization can decide which acknowledgement method is required for each visit type.

If the customer is unavailable or refuses acknowledgement, the employee must select a reason and submit an exception.

A missing signature must not be silently treated as successful acknowledgement.

---

# 12. Visit Completion and Submission

## 12.1 Completion Requirements

A visit can be submitted only after all mandatory requirements are satisfied or an authorized exception is recorded.

Typical requirements:

- Valid check-in.
- Required checklist completed.
- Required photographs captured.
- Work notes provided where mandatory.
- Visit outcome selected.
- Customer acknowledgement collected or exception recorded.
- Checkout completed.

The system should display incomplete requirements before submission.

## 12.2 Visit Outcomes

Employees must select an appropriate outcome.

Supported outcomes:

1. Successfully completed.
2. Partially completed.
3. Customer unavailable.
4. Customer refused service.
5. Work could not be completed.
6. Required equipment unavailable.
7. Site inaccessible.
8. Rescheduled.
9. Follow-up required.

Each outcome can have additional mandatory questions.

For example:

If the employee selects "Work could not be completed", the application must request a reason.

## 12.3 Visit Submission

After submission:

- The visit becomes submitted for review.
- Required evidence is attached.
- The visit activity history is updated.
- The employee receives confirmation.
- The manager receives a notification if review is required.

Submitted records must not be silently editable.

Any corrections must follow the defined correction or review workflow.

---

# 13. Manager Review and Approval

## 13.1 Review Queue

Managers should have a centralized review area.

It should show:

- Visits awaiting review.
- Visits with missing evidence.
- Visits with GPS exceptions.
- Visits with customer acknowledgement exceptions.
- Visits with incomplete checklists.
- Visits with unusual duration.
- Visits requiring follow-up.

## 13.2 Review Details

A manager should be able to inspect:

- Customer information.
- Employee information.
- Scheduled visit details.
- Check-in and checkout locations.
- GPS verification results.
- Work duration.
- Checklist responses.
- Photographs.
- Notes.
- Customer acknowledgement.
- Visit outcome.
- Previous corrections.

## 13.3 Review Actions

Managers can:

**Approve**

The visit becomes approved.

**Request correction**

The visit is returned to the employee with specific correction instructions.

**Reject**

The visit is rejected with a mandatory reason.

**Mark for investigation**

The visit is flagged for additional review.

## 13.4 Approval Rules

- Managers cannot approve visits outside their authorized scope.
- Rejected visits must have a recorded reason.
- Correction requests must specify what needs to be corrected.
- Employees must receive notifications about review decisions.
- Approved visits must be locked against ordinary employee modification.
- Any administrative correction to an approved record must be recorded in the activity history.

Organizations should be able to configure automatic approval for visits that satisfy all mandatory rules.

---

# 14. Missed, Delayed and Incomplete Visits

This module is essential for real business operations.

FieldVisit must not treat every visit that is not completed as the same problem.

## 14.1 Missed Visits

A visit is considered missed when its configured completion deadline expires without a valid completion or approved rescheduling.

The deadline should be based on scheduled time, grace period and company policy.

Possible reasons:

- Employee did not attend.
- Employee was unavailable.
- Customer was unavailable.
- Visit was forgotten.
- Operational issue.
- Employee reassigned.
- Other.

The employee or manager must provide a reason where required.

## 14.2 Delayed Visits

A visit is delayed when the employee has not checked in within the configured arrival window.

Managers should receive notifications for overdue visits.

The employee can provide a delay reason.

## 14.3 Incomplete Visits

A visit is incomplete when the work was started but the required work or evidence was not submitted.

Examples:

- Missing photographs.
- Incomplete checklist.
- Customer acknowledgement missing.
- Work not completed.
- Checkout missing.

The system should show the exact missing requirements.

## 14.4 Cancelled Visits

Managers can cancel visits with a reason.

Cancelled visits must not count as missed visits.

The system must preserve cancellation history.

## 14.5 Exception Resolution

Every exception should have:

- Exception type.
- Related visit.
- Employee.
- Reason.
- Supporting evidence.
- Assigned reviewer.
- Resolution status.
- Resolution notes.
- Resolution timestamp.

Supported statuses:

- Open.
- Under review.
- Approved.
- Rejected.
- Resolved.

---

# 15. Follow-up Management

FieldVisit should allow businesses to manage work that cannot be completed in a single visit.

## 15.1 Follow-up Creation

Follow-ups can be created by:

- Field employees during visit submission.
- Managers during visit review.
- Administrators from customer history.

Follow-up information:

- Customer.
- Customer location.
- Related visit.
- Follow-up reason.
- Required action.
- Assigned employee.
- Due date.
- Priority.

## 15.2 Follow-up Workflow

Example:

An AC technician visits a customer and identifies a damaged component.

The technician records the issue and selects "Follow-up required".

The manager reviews the visit and creates a follow-up assignment.

The employee receives the new assignment.

The employee visits again and completes the required work.

The original visit and follow-up visit remain connected.

## 15.3 Follow-up Statuses

- Open.
- Assigned.
- In progress.
- Completed.
- Overdue.
- Cancelled.

A follow-up should not be marked completed merely because a new visit was scheduled.

Completion must be supported by the appropriate visit workflow.

---

# 16. Manager Dashboard and Operational Monitoring

The web application must provide a clear view of the company's daily field operations.

## 16.1 Main Dashboard

Display:

- Total scheduled visits.
- Assigned visits.
- Completed visits.
- Approved visits.
- In-progress visits.
- Pending visits.
- Missed visits.
- Delayed visits.
- Visits requiring review.
- Follow-ups due.
- Overdue follow-ups.

All metrics must respect the selected date range and user permissions.

## 16.2 Employee Performance

For each employee:

- Total assigned visits.
- Completed visits.
- Approved visits.
- Missed visits.
- Delayed visits.
- Average visit duration.
- Follow-ups generated.
- Follow-ups completed.
- Evidence completeness.
- Customer acknowledgement rate.

Performance metrics must be interpreted carefully.

For example, an employee should not be penalized for a customer cancellation or an approved location exception.

## 16.3 Visit Map

Managers should be able to view:

- Customer locations.
- Assigned visits.
- Verified check-in locations.
- Completed visits.
- Missed visits.
- Delayed visits.

The initial product should focus on visit-related location records rather than continuous employee surveillance.

## 16.4 Visit Calendar

Provide:

- Daily calendar.
- Weekly calendar.
- Monthly calendar.
- Employee filter.
- Branch filter.
- Visit type filter.
- Status filter.

Managers should be able to reschedule visits from the calendar according to their permissions.

---

# 17. Reports and Analytics

Reports should provide actionable business information, not merely counts.

## 17.1 Daily Visit Report

Include:

- Employee.
- Customer.
- Location.
- Scheduled time.
- Actual arrival time.
- Checkout time.
- Duration.
- Outcome.
- Verification status.
- Approval status.

## 17.2 Employee Performance Report

Include:

- Assigned visits.
- Completed visits.
- Missed visits.
- Delayed visits.
- Approved visits.
- Follow-ups.
- Completion percentage.
- Average duration.

## 17.3 Customer Visit History Report

Include:

- Total visits.
- Completed visits.
- Missed visits.
- Last visit date.
- Outstanding follow-ups.
- Open issues.

## 17.4 Exception Report

Include:

- GPS exceptions.
- Missing evidence.
- Rejected visits.
- Failed check-ins.
- Unacknowledged work.
- Unresolved issues.

## 17.5 Report Filters

All applicable reports should support:

- Date range.
- Employee.
- Manager.
- Branch.
- Customer.
- Visit type.
- Visit status.
- Outcome.

## 17.6 Export

Authorized users should be able to export reports in CSV or Excel-compatible formats.

Exports must respect the user's data access permissions.

---

# 18. Notifications and Reminders

The product must provide timely notifications for operational events.

## 18.1 Employee Notifications

Notify employees when:

- A new visit is assigned.
- An existing visit is changed.
- A visit is cancelled.
- A visit is rescheduled.
- A manager requests corrections.
- A visit is rejected.
- A follow-up is assigned.
- A visit deadline is approaching.

## 18.2 Manager Notifications

Notify managers when:

- An employee checks in.
- An employee checks out.
- A visit becomes overdue.
- A visit is missed.
- A GPS exception is submitted.
- Required evidence is missing.
- A visit is submitted for approval.
- A follow-up becomes overdue.
- An employee requests rescheduling.

## 18.3 Notification Preferences

The system should support:

- In-app notifications.
- Mobile push notifications.
- Email notifications.

The company should be able to configure notification categories.

Notifications must not create duplicates for the same event.

---

# 19. Offline Operation and Synchronization

Field employees may work in areas with poor connectivity.

The mobile application must support controlled offline operation.

## 19.1 Offline Capabilities

Employees should be able to:

- View previously synchronized assignments.
- Access customer details already downloaded.
- Complete checklists.
- Capture photographs.
- Save notes.
- Record visit actions.
- Queue check-in and checkout events.
- Prepare visit submissions.

## 19.2 Synchronization Behaviour

When connectivity becomes available:

1. The application detects connectivity.
2. Pending operations enter the synchronization process.
3. Data is uploaded.
4. Photographs are uploaded.
5. The server validates the operations.
6. Successful records are acknowledged.
7. Rejected or conflicting records are displayed.
8. The employee can take corrective action.

## 19.3 Offline Verification Rules

Offline check-in must not automatically be presented as server-verified GPS attendance.

The system must distinguish:

- Captured offline.
- Uploaded.
- Server validated.
- Exception pending.
- Rejected.

Offline timestamps and location evidence should be preserved.

The system must detect duplicate submissions and avoid creating duplicate visits or evidence.

---

# 20. Activity History and Record Integrity

Every important operational action must be recorded.

Examples:

- Visit created.
- Visit assigned.
- Employee changed.
- Visit rescheduled.
- Employee checked in.
- GPS exception requested.
- Photograph uploaded.
- Checklist submitted.
- Customer acknowledgement collected.
- Visit completed.
- Manager approved.
- Manager rejected.
- Follow-up created.

Each activity should record:

- Actor.
- Action.
- Related record.
- Timestamp.
- Previous value where applicable.
- New value where applicable.
- Reason where required.

Submitted and approved records must not be silently rewritten.

Authorized administrative corrections must remain traceable.

---

# 21. Subscription and Billing Management

FieldVisit is a subscription-based SaaS product.

The company should be able to manage its subscription independently.

## 21.1 Subscription Plans

Initial proposed plans:

**Starter – ₹999/month**

- Up to 5 active field employees.
- Basic visit management.
- GPS verification.
- Evidence collection.
- Basic reports.

**Growth – ₹2,499/month**

- Up to 15 active field employees.
- Advanced checklists.
- Multiple managers.
- Customer acknowledgement.
- Follow-ups.
- Advanced reports.

**Business – ₹4,999/month**

- Up to 40 active field employees.
- Multiple branches.
- Advanced permissions.
- Custom workflows.
- Extended operational reporting.

These are initial commercial hypotheses and must be validated with actual customers.

## 21.2 Subscription Rules

The system should support:

- Monthly subscriptions.
- Annual subscriptions.
- Trial periods.
- Plan upgrades.
- Plan downgrades.
- Payment history.
- Invoices.
- Renewal reminders.
- Failed payment handling.
- Subscription cancellation.

## 21.3 Employee Seat Calculation

Only active field employee accounts should consume field employee seats.

Invited, inactive or deactivated employees should not consume active seats unless a plan explicitly defines otherwise.

Administrators and reporting users should have clearly defined plan limits.

## 21.4 Subscription Expiry

The product must not unexpectedly delete customer data when a subscription expires.

Suggested behaviour:

- Notify administrators before expiry.
- Allow a configurable grace period.
- Restrict new operational activity after the grace period.
- Preserve historical business records.
- Allow billing and subscription access.
- Restore normal operations after successful renewal.

---

# 22. Security, Privacy and Business Settings

The product handles employee location and customer evidence, so privacy and data security must be built into the operating rules.

Required product behaviour:

- Role-based access.
- Organization-level data isolation.
- Restricted location-history access.
- Secure login sessions.
- Account recovery.
- Device/session management.
- Configurable evidence retention.
- Secure document access.
- Activity history.
- Account deactivation.
- Data export.
- Organization data deletion request workflow.

Location collection should be transparent and limited to the purposes and events disclosed to employees.

Continuous background tracking should not be enabled by default.

The company must be able to configure which users can access photographs, signatures and location information.

Data retention and deletion must follow applicable legal and contractual requirements.

---

# 23. Complete End-to-End Business Workflows

This section defines how all the modules work together.

## Workflow A: New Company Onboarding

1. Company owner registers.
2. Company verifies contact information.
3. Organization workspace is created.
4. Owner completes business profile.
5. Owner configures working days and hours.
6. Owner configures default GPS radius.
7. Owner creates branches if required.
8. Owner invites employees.
9. Owner creates manager accounts.
10. Owner adds customers.
11. Owner creates customer locations.
12. Owner configures visit types.
13. Owner configures checklists.
14. Owner is directed to the visit management dashboard.

**Expected result:** The business is ready to begin scheduling visits.

## Workflow B: Employee Onboarding

1. Administrator creates an employee.
2. Invitation is sent.
3. Employee accepts invitation.
4. Employee verifies their account.
5. Employee sets login credentials.
6. Employee accesses the mobile application.
7. Employee grants required permissions.
8. Employee sees their profile and assigned manager.
9. Employee receives assigned visits.

**Expected result:** Employee is ready to perform assigned field work.

## Workflow C: Customer Registration and Visit Assignment

1. Manager creates a customer.
2. Manager adds customer contact information.
3. Manager creates a physical customer location.
4. System records location coordinates.
5. Manager selects visit type.
6. Manager schedules the visit.
7. Manager assigns an employee.
8. System checks scheduling conflicts.
9. Manager confirms assignment.
10. Employee receives notification.
11. Visit appears in the employee's schedule.

**Expected result:** A complete visit assignment exists with an identified customer, location, employee and schedule.

## Workflow D: Normal Successful Visit

1. Employee opens the assigned visit.
2. Employee reviews instructions.
3. Employee navigates to customer location.
4. Employee reaches the location.
5. Employee initiates check-in.
6. System captures GPS information.
7. System verifies geofence conditions.
8. Check-in is accepted.
9. Employee starts the work.
10. Employee completes the checklist.
11. Employee captures required photographs.
12. Employee records work notes.
13. Employee obtains customer acknowledgement.
14. Employee initiates checkout.
15. System records checkout.
16. Employee selects the final outcome.
17. Employee submits the visit.
18. Manager receives notification.
19. Manager reviews the visit if approval is required.
20. Visit is approved.
21. Customer history is updated.
22. Reports are updated.

**Expected result:** A fully documented and verified customer visit.

## Workflow E: Employee Outside Geofence

1. Employee reaches the customer.
2. Employee initiates check-in.
3. GPS indicates a location outside the permitted radius.
4. System explains the issue.
5. Employee retries location acquisition.
6. If still outside, employee requests an exception where permitted.
7. Employee provides a reason.
8. Supporting evidence is collected if required.
9. Manager receives an exception notification.
10. Manager reviews the request.
11. Manager approves or rejects.
12. The system records the decision.
13. The visit continues or remains blocked according to company policy.

**Expected result:** Location exceptions are handled transparently and never silently classified as verified.

## Workflow F: Customer Unavailable

1. Employee reaches the location.
2. Employee verifies arrival.
3. Employee attempts to contact the customer.
4. Customer is unavailable.
5. Employee selects the appropriate visit outcome.
6. Employee records the reason.
7. Employee captures evidence if required.
8. Employee submits the visit.
9. Manager receives notification.
10. Manager reviews the outcome.
11. Manager creates a follow-up if necessary.
12. A new visit is scheduled.

**Expected result:** The unsuccessful visit is recorded accurately, with a clear next action.

## Workflow G: Incomplete Work

1. Employee checks in.
2. Employee starts work.
3. Employee discovers an issue.
4. Employee records the issue.
5. Employee captures photographs.
6. Employee selects partially completed or follow-up required.
7. Employee submits the visit.
8. Manager reviews the evidence.
9. Manager creates a follow-up assignment.
10. Employee receives the new assignment.
11. Employee completes the remaining work in a new visit.
12. Both visits remain linked in customer history.

**Expected result:** Incomplete work is traceable and does not disappear from operational reporting.

## Workflow H: Missed Visit

1. Visit is assigned.
2. Employee does not check in.
3. Scheduled arrival window expires.
4. System marks the visit as overdue.
5. Employee and manager receive notifications.
6. Configured grace period expires.
7. Visit becomes missed if no valid resolution exists.
8. Manager reviews the reason.
9. Manager decides whether to reassign, reschedule or cancel.
10. Historical visit record is retained.

**Expected result:** Missed visits are visible and actionable.

## Workflow I: Manager Requests Correction

1. Employee submits visit.
2. Manager reviews the submission.
3. Manager identifies missing evidence.
4. Manager requests correction.
5. Employee receives notification.
6. Employee reviews correction instructions.
7. Employee submits the additional information.
8. Manager reviews again.
9. Manager approves or rejects.
10. All previous actions remain in the activity history.

**Expected result:** Corrections happen through a controlled process.

## Workflow J: Subscription Expiry

1. Subscription approaches renewal.
2. Administrator receives reminders.
3. Subscription expires.
4. Grace-period rules apply.
5. If payment is not received, operational restrictions are applied.
6. Historical records remain available according to the retention policy.
7. Administrator completes payment.
8. Subscription becomes active.
9. Normal company operations resume.

**Expected result:** Billing problems do not destroy business records.

---

# 24. Product Pages and Navigation

## Web Application Navigation

**Main Dashboard**
- Overview.
- Daily operations.
- Activity summary.

**Field Operations**
- All visits.
- Calendar.
- Visit assignments.
- Map.
- Pending review.
- Exceptions.

**Customers**
- Customer list.
- Customer locations.
- Customer history.
- Import customers.

**Employees**
- Employee list.
- Employee profiles.
- Managers.
- Employee activity.

**Workflows**
- Visit types.
- Checklist templates.
- Evidence requirements.
- Approval policies.

**Follow-ups**
- Open follow-ups.
- Assigned follow-ups.
- Overdue follow-ups.
- Completed follow-ups.

**Reports**
- Daily visits.
- Employee performance.
- Customer history.
- Exceptions.
- Evidence completeness.

**Settings**
- Company profile.
- Branches.
- Roles and permissions.
- Working hours.
- GPS policies.
- Notifications.
- Subscription.
- Billing.

## Mobile Application Navigation

- Home.
- My Visits.
- Calendar.
- Notifications.
- History.
- Profile.

The main action should always be accessing the employee's next assigned visit.

---

# 25. Business Rules That Must Never Be Violated

1. Every visit must belong to an organization.
2. Every visit must have an identified customer location.
3. Every assigned visit must have an authorized employee.
4. Employees cannot access another organization's records.
5. GPS verification must be performed or validated by the server.
6. A GPS exception must never silently become a verified check-in.
7. A missed visit must not be counted as a cancelled visit.
8. An incomplete visit must not automatically be counted as successful.
9. Mandatory evidence cannot be silently skipped.
10. A submitted visit cannot be silently modified.
11. An approved visit cannot be modified through ordinary employee operations.
12. Rejected visits must have a reason.
13. Manager approval must respect access permissions.
14. Reassignments must preserve historical assignment information.
15. Rescheduled visits must preserve their previous schedule.
16. Follow-ups must remain connected to their originating visit.
17. Customer acknowledgement must be distinguishable from employee-submitted notes.
18. Offline-captured records must be distinguishable from server-verified records.
19. Cancelled visits must not count as completed or missed.
20. Historical records must remain accessible according to the company's retention and access policies.

---

# 26. Operational Edge Cases

The product must handle real-world scenarios, not just the ideal workflow.

| Scenario | Expected behaviour |
|---|---|
| Employee loses internet | Save operations locally and synchronize later |
| GPS unavailable | Request retry or authorized exception |
| Customer location incorrect | Allow authorized location correction |
| Employee assigned to overlapping visits | Warn manager before confirmation |
| Employee leaves company | Deactivate account and resolve future assignments |
| Customer cancels appointment | Record cancellation and reason |
| Employee forgets checkout | Flag incomplete visit and request correction |
| Customer refuses signature | Record refusal and apply configured exception |
| Photograph upload fails | Retain pending upload and retry |
| Employee submits twice | Prevent duplicate submission |
| Manager changes assignment | Notify employee and preserve history |
| Subscription expires | Apply configured restrictions without deleting records |
| Device changes | Require authorized login and device registration |
| Employee changes phone time | Use server timestamps for authoritative event records |
| Duplicate customer import | Flag duplicates for review |
| Two managers edit a visit | Prevent conflicting updates and preserve activity history |
| Employee reports emergency | Allow manager-authorized cancellation or reassignment |
| Visit starts offline | Preserve captured status and validate during synchronization |

---

# 27. Commercially Ready V1 Acceptance Criteria

The product should not be considered ready for commercial release until all the following conditions are met.

## Organization

- [ ] A business can register independently.
- [ ] Company workspace is isolated.
- [ ] Administrator can configure company settings.
- [ ] Branches can be created and managed.

## Employee Management

- [ ] Employees can be invited.
- [ ] Employees can activate their accounts.
- [ ] Managers can be assigned.
- [ ] Inactive employees cannot receive new assignments.
- [ ] Employee access follows permissions.

## Customer Management

- [ ] Customers can be created and edited.
- [ ] Multiple locations can be managed.
- [ ] GPS coordinates can be registered.
- [ ] Customers can be imported.
- [ ] Customer history is available.

## Visit Management

- [ ] Managers can create visits.
- [ ] Visits can be assigned and reassigned.
- [ ] Scheduling conflicts are identified.
- [ ] Recurring visits work.
- [ ] Rescheduling preserves history.
- [ ] Cancellation works correctly.

## Mobile Operations

- [ ] Employees can view assignments.
- [ ] GPS check-in works.
- [ ] Geofence rules are enforced.
- [ ] GPS exceptions can be managed.
- [ ] Checklists work.
- [ ] Photographs can be captured.
- [ ] Customer acknowledgement works.
- [ ] Checkout works.
- [ ] Visit submission works.

## Review and Exceptions

- [ ] Managers can review visits.
- [ ] Managers can approve and reject.
- [ ] Corrections can be requested.
- [ ] Missed visits are handled.
- [ ] Incomplete visits are handled.
- [ ] Follow-ups can be created and completed.

## Reports

- [ ] Daily reports work.
- [ ] Employee reports work.
- [ ] Customer history reports work.
- [ ] Exception reports work.
- [ ] Export works.

## Reliability and Security

- [ ] Offline operations are preserved.
- [ ] Synchronization prevents duplicate submissions.
- [ ] Tenant isolation is enforced.
- [ ] Role permissions are enforced.
- [ ] Evidence access is restricted.
- [ ] Important actions are traceable.
- [ ] Subscription restrictions work.
- [ ] Data retention and deletion workflows work.

---

# 28. Future Product Expansion

The following capabilities should be considered in future product versions. They should not delay the initial commercial release.

## V2 – Advanced Field Operations

- Route optimization.
- Visit territory management.
- Advanced recurring schedules.
- Advanced customer communication.
- More sophisticated configurable approval workflows.
- Automated service reminders.
- Advanced analytics.
- Customer self-service visit confirmation.

## V3 – Industry-Specific Capabilities

**FMCG and Distribution**
- Retail outlet visits.
- Dealer management.
- Product availability.
- Stock observations.
- Order collection.

**Inspection Businesses**
- Advanced inspection forms.
- Property inspection templates.
- Damage reports.
- Document-heavy inspection workflows.

**Field Service Businesses**
- Service contracts.
- Maintenance schedules.
- Equipment history.
- Spare-parts tracking.
- Service quotations.

These should be separate industry capabilities rather than forcing every customer to use irrelevant features.

## V4 – Integrations and Enterprise

- Accounting integrations.
- CRM integrations.
- WhatsApp business notifications.
- Public API access.
- Webhooks.
- Enterprise single sign-on.
- White-label applications.
- Advanced data exports.
- Multi-country support.

---

# 29. Product Success Metrics

The product should be evaluated based on customer value and operational adoption.

Important metrics:

**Product adoption**
- Number of active organizations.
- Number of active employees.
- Daily active field employees.
- Weekly active managers.

**Operational effectiveness**
- Percentage of assigned visits completed.
- Percentage of visits with complete evidence.
- Number of missed visits.
- Average time to resolve exceptions.
- Follow-up completion rate.

**Business performance**
- Trial-to-paid conversion.
- Monthly recurring revenue.
- Customer retention.
- Subscription upgrades.
- Customer acquisition cost.
- Support requests per organization.

The main product success indicator should be whether businesses consistently use FieldVisit to manage real customer visits instead of relying on WhatsApp and spreadsheets.

---

# 30. Final Product Definition

FieldVisit is a commercially ready field operations platform designed to help service businesses manage their distributed workforce.

The product provides a complete operational lifecycle:

**Organization Setup → Employee Management → Customer Management → Visit Configuration → Visit Scheduling → Employee Assignment → GPS Verification → Work Execution → Evidence Collection → Customer Acknowledgement → Visit Submission → Manager Review → Exception Resolution → Follow-up Management → Reporting.**

The initial product should be focused on field service and maintenance companies, while its configurable visit workflows should allow future expansion into inspection, FMCG, insurance and other industries.

The product must be reliable enough for a real business to depend on for its daily operations.

The objective is not to build the largest possible software product in the first release.

The objective is to build a complete, dependable product for one well-defined business problem, with a foundation that supports future commercial expansion.

**End of Product Requirements Document.**