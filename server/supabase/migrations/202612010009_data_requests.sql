begin;

create table fieldvisit.data_requests (
  id integer generated always as identity primary key,
  org_id integer not null,
  requested_by integer not null,
  resolved_by integer,
  kind text not null check (kind in ('export','deletion')),
  status text not null default 'Pending' check (status in ('Pending','Cancelled','Completed')),
  reason text not null default '',
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (org_id) references fieldvisit.organizations(id) on delete no action,
  foreign key (org_id,requested_by) references fieldvisit.users(org_id,id) on delete no action,
  foreign key (org_id,resolved_by) references fieldvisit.users(org_id,id) on delete no action
);
create unique index data_requests_org_id_id_key on fieldvisit.data_requests(org_id,id);
create index data_requests_org_status_requested on fieldvisit.data_requests(org_id,status,requested_at);
alter table fieldvisit.data_requests enable row level security;
create policy data_requests_tenant on fieldvisit.data_requests using (
  org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer
);
do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant select, insert, update on fieldvisit.data_requests to fieldvisit_app;
    grant usage, select on sequence fieldvisit.data_requests_id_seq to fieldvisit_app;
  end if;
end $$;

commit;
