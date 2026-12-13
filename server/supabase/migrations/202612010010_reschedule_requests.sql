begin;

create table fieldvisit.visit_reschedule_requests (
  id integer generated always as identity primary key,
  org_id integer not null,
  visit_id integer not null,
  requested_by integer not null,
  reviewed_by integer,
  requested_at timestamptz not null default now(),
  proposed_scheduled_at timestamptz not null,
  reason text not null,
  status text not null default 'Pending' check (status in ('Pending','Suggested','Approved','Rejected','Cancelled')),
  reviewed_at timestamptz,
  review_reason text not null default '',
  foreign key (org_id,visit_id) references fieldvisit.visits(org_id,id) on delete no action,
  foreign key (org_id,requested_by) references fieldvisit.users(org_id,id) on delete no action,
  foreign key (org_id,reviewed_by) references fieldvisit.users(org_id,id) on delete no action
);
create unique index visit_reschedule_requests_org_id_id_key on fieldvisit.visit_reschedule_requests(org_id,id);
create unique index visit_reschedule_requests_pending_visit on fieldvisit.visit_reschedule_requests(org_id,visit_id) where status='Pending';
create index visit_reschedule_requests_org_status on fieldvisit.visit_reschedule_requests(org_id,status,requested_at);
alter table fieldvisit.visit_reschedule_requests enable row level security;
create policy visit_reschedule_requests_tenant on fieldvisit.visit_reschedule_requests using (
  org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer
);
do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant select, insert, update on fieldvisit.visit_reschedule_requests to fieldvisit_app;
    grant usage, select on sequence fieldvisit.visit_reschedule_requests_id_seq to fieldvisit_app;
  end if;
end $$;

commit;
