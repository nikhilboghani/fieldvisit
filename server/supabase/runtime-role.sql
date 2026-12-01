-- Run as the database administrator after the migration.
-- Set a strong password separately in the SQL editor, outside this tracked file.
create role fieldvisit_app login nobypassrls;
grant usage on schema fieldvisit to fieldvisit_app;
grant select, insert, update on fieldvisit.organizations, fieldvisit.users to fieldvisit_app;
grant select, insert, delete on fieldvisit.sessions to fieldvisit_app;
grant select, insert, update on fieldvisit.branches, fieldvisit.employees,
  fieldvisit.customers, fieldvisit.locations, fieldvisit.workflows, fieldvisit.visits,
  fieldvisit.followups to fieldvisit_app;
grant select, insert on fieldvisit.activity to fieldvisit_app;
grant usage, select on all sequences in schema fieldvisit to fieldvisit_app;

grant select on fieldvisit.platform_admins to fieldvisit_app;
grant insert on fieldvisit.platform_access_log to fieldvisit_app;
grant select, insert, delete on fieldvisit.visit_photos to fieldvisit_app;
grant select, insert, update on fieldvisit.visit_notifications to fieldvisit_app;
