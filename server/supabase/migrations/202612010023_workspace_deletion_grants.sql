begin;

alter table fieldvisit.platform_access_log enable row level security;
create policy platform_access_log_tenant on fieldvisit.platform_access_log using (
  org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer
) with check (
  org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer
);

do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant delete on fieldvisit.visit_notifications, fieldvisit.data_requests,
      fieldvisit.report_exports, fieldvisit.report_schedules to fieldvisit_app;
    grant select (org_id), delete on fieldvisit.platform_access_log to fieldvisit_app;
  end if;
end $$;

commit;
