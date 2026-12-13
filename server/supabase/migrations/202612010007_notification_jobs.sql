begin;
create table fieldvisit.notification_jobs (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id),
  visit_id integer not null,
  recipient_id integer not null,
  kind text not null check (kind in ('Assignment reminder','Overdue reminder')),
  scheduled_for timestamptz not null,
  status text not null default 'Pending' check (status in ('Pending','Delivered','Failed','Cancelled')),
  attempts integer not null default 0 check (attempts between 0 and 20),
  last_error text not null default '',
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, visit_id, recipient_id, kind),
  foreign key (org_id, visit_id) references fieldvisit.visits(org_id, id) on delete cascade,
  foreign key (org_id, recipient_id) references fieldvisit.users(org_id, id)
);
create index notification_jobs_due_idx on fieldvisit.notification_jobs(status, scheduled_for);
alter table fieldvisit.notification_jobs enable row level security;
create policy notification_jobs_tenant on fieldvisit.notification_jobs
  using (org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer)
  with check (org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer);
do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant select, insert, update, delete on fieldvisit.notification_jobs to fieldvisit_app;
    grant usage, select on sequence fieldvisit.notification_jobs_id_seq to fieldvisit_app;
  end if;
end $$;
commit;
