-- Run as the database administrator after the migration.
-- Set a strong password separately in the SQL editor, outside this tracked file.
create role fieldvisit_app login nobypassrls;
grant usage on schema fieldvisit to fieldvisit_app;
grant select, insert, update on fieldvisit.organizations, fieldvisit.users to fieldvisit_app;
grant select, insert, delete on fieldvisit.sessions to fieldvisit_app;
grant select, insert, update on fieldvisit.branches, fieldvisit.employees,
  fieldvisit.customers, fieldvisit.locations, fieldvisit.workflows, fieldvisit.visits,
  fieldvisit.followups to fieldvisit_app;
grant select, insert, delete on fieldvisit.employee_branch_access to fieldvisit_app;
grant select, insert on fieldvisit.invitation_events to fieldvisit_app;
grant select, insert, update, delete on fieldvisit.notification_jobs to fieldvisit_app;
grant select, insert, update on fieldvisit.data_requests to fieldvisit_app;
grant select, insert, update, delete on fieldvisit.evidence_preservation_holds to fieldvisit_app;
grant select, insert on fieldvisit.billing_events to fieldvisit_app;
grant usage, select on sequence fieldvisit.billing_events_id_seq to fieldvisit_app;
grant usage, select on sequence fieldvisit.data_requests_id_seq to fieldvisit_app;
grant usage, select on sequence fieldvisit.evidence_preservation_holds_id_seq to fieldvisit_app;
grant select, insert, update on fieldvisit.visit_reschedule_requests to fieldvisit_app;
grant usage, select on sequence fieldvisit.visit_reschedule_requests_id_seq to fieldvisit_app;
grant select, insert, delete on fieldvisit.visit_assignees to fieldvisit_app;
grant select, insert on fieldvisit.activity to fieldvisit_app;
grant usage, select on all sequences in schema fieldvisit to fieldvisit_app;

grant select on fieldvisit.platform_admins to fieldvisit_app;
grant insert on fieldvisit.platform_access_log to fieldvisit_app;
grant select (org_id) on fieldvisit.platform_access_log to fieldvisit_app;
grant select, insert, delete on fieldvisit.visit_photos to fieldvisit_app;
grant select, insert, update on fieldvisit.report_schedules, fieldvisit.report_exports to fieldvisit_app;
grant select, insert, update, delete on fieldvisit.customer_imports to fieldvisit_app;
grant usage, select on sequence fieldvisit.report_schedules_id_seq, fieldvisit.report_exports_id_seq to fieldvisit_app;
grant select, insert, update on fieldvisit.billing_invoices to fieldvisit_app;
grant usage, select on sequence fieldvisit.billing_invoices_id_seq to fieldvisit_app;
grant delete on fieldvisit.organizations, fieldvisit.users, fieldvisit.employees, fieldvisit.branches,
  fieldvisit.customers, fieldvisit.locations, fieldvisit.workflows, fieldvisit.visits,
  fieldvisit.activity, fieldvisit.followups, fieldvisit.visit_reschedule_requests,
  fieldvisit.invitation_events, fieldvisit.billing_events, fieldvisit.platform_access_log to fieldvisit_app;
grant select, insert, update on fieldvisit.visit_notifications to fieldvisit_app;
grant delete on fieldvisit.visit_notifications, fieldvisit.data_requests,
  fieldvisit.report_exports, fieldvisit.report_schedules to fieldvisit_app;
