export const migrations = [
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
  [
    "202612010002_operating_policies.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='organizations' and column_name='working_days') as applied",
  ],
  [
    "202612010003_subscriptions.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='organizations' and column_name='subscription_plan') as applied",
  ],
  [
    "202612010004_employee_reporting_manager.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='employees' and column_name='reporting_manager_id') as applied",
  ],
  [
    "202612010005_employee_branch_access.sql",
    "select to_regclass('fieldvisit.employee_branch_access') is not null as applied",
  ],
  [
    "202612010006_invitation_events.sql",
    "select to_regclass('fieldvisit.invitation_events') is not null as applied",
  ],
  [
    "202612010007_notification_jobs.sql",
    "select to_regclass('fieldvisit.notification_jobs') is not null as applied",
  ],
  [
    "202612010008_document_attachments.sql",
    "select exists(select from pg_constraint where conname='visit_photos_mime_check' and pg_get_constraintdef(oid) like '%application/pdf%') and exists(select from pg_constraint where conname='visit_photos_source_check' and pg_get_constraintdef(oid) like '%attachment%') as applied",
  ],
  [
    "202612010009_data_requests.sql",
    "select to_regclass('fieldvisit.data_requests') is not null as applied",
  ],
  [
    "202612010010_reschedule_requests.sql",
    "select to_regclass('fieldvisit.visit_reschedule_requests') is not null as applied",
  ],
  [
    "202612010011_visit_assignees.sql",
    "select to_regclass('fieldvisit.visit_assignees') is not null as applied",
  ],
  [
    "202612010012_reschedule_suggestions.sql",
    "select exists(select from pg_constraint where conname='visit_reschedule_requests_status_check' and pg_get_constraintdef(oid) like '%Suggested%') as applied",
  ],
  [
    "202612010013_billing_lifecycle.sql",
    "select to_regclass('fieldvisit.billing_events') is not null and exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='organizations' and column_name='subscription_cancel_at') as applied",
  ],
  [
    "202612010014_controlled_deletion.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='data_requests' and column_name='execute_after') as applied",
  ],
  [
    "202612010015_scheduled_reports.sql",
    "select to_regclass('fieldvisit.report_schedules') is not null and to_regclass('fieldvisit.report_exports') is not null as applied",
  ],
  [
    "202612010016_billing_invoices.sql",
    "select to_regclass('fieldvisit.billing_invoices') is not null as applied",
  ],
  [
    "202612010017_billing_grace.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='organizations' and column_name='billing_grace_days') as applied",
  ],
  [
    "202612010018_stripe_checkout.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='organizations' and column_name='stripe_customer_id') as applied",
  ],
  [
    "202612010019_billing_retries.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='billing_invoices' and column_name='next_retry_at') as applied",
  ],
  [
    "202612010020_external_notifications.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='notification_jobs' and column_name='email_status') as applied",
  ],
  [
    "202612010021_followup_return_visits.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='followups' and column_name='return_visit_id') as applied",
  ],
  [
    "202612010022_evidence_upload_ids.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='visit_photos' and column_name='upload_id') as applied",
  ],
  [
    "202612010023_workspace_deletion_grants.sql",
    "select exists(select from pg_policies where schemaname='fieldvisit' and tablename='platform_access_log' and policyname='platform_access_log_tenant') and case when exists(select from pg_roles where rolname='fieldvisit_app') then has_table_privilege('fieldvisit_app', 'fieldvisit.visit_notifications', 'DELETE') and has_table_privilege('fieldvisit_app', 'fieldvisit.data_requests', 'DELETE') and has_table_privilege('fieldvisit_app', 'fieldvisit.report_exports', 'DELETE') and has_table_privilege('fieldvisit_app', 'fieldvisit.report_schedules', 'DELETE') and has_column_privilege('fieldvisit_app', 'fieldvisit.platform_access_log', 'org_id', 'SELECT') else true end as applied",
  ],
  [
    "202612010024_customer_import_history.sql",
    "select to_regclass('fieldvisit.customer_imports') is not null as applied",
  ],
  [
    "202612010025_notification_preferences.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='organizations' and column_name='notification_preferences') as applied",
  ],
  [
    "202612010026_evidence_metadata.sql",
    "select exists(select from information_schema.columns where table_schema='fieldvisit' and table_name='visit_photos' and column_name='sha256') as applied",
  ],
  [
    "202612010027_evidence_preservation_holds.sql",
    "select exists(select from information_schema.tables where table_schema='fieldvisit' and table_name='evidence_preservation_holds') as applied",
  ],
] as const;
