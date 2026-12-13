begin;
alter table fieldvisit.data_requests drop constraint if exists data_requests_status_check;
alter table fieldvisit.data_requests add constraint data_requests_status_check check (status in ('Pending','Scheduled','Cancelled','Completed'));
alter table fieldvisit.data_requests add column if not exists execute_after timestamptz;
alter table fieldvisit.data_requests add column if not exists confirmation_hash text;
do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant delete on fieldvisit.organizations, fieldvisit.users, fieldvisit.employees, fieldvisit.branches,
      fieldvisit.customers, fieldvisit.locations, fieldvisit.workflows, fieldvisit.visits,
      fieldvisit.activity, fieldvisit.followups, fieldvisit.visit_reschedule_requests,
      fieldvisit.invitation_events, fieldvisit.billing_events, fieldvisit.platform_access_log to fieldvisit_app;
  end if;
end $$;
commit;
