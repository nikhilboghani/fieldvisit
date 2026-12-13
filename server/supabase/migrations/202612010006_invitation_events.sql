begin;
create table fieldvisit.invitation_events (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id),
  member_id integer not null,
  action text not null check (action in ('Created','Resent','Cancelled','Accepted')),
  channel text not null default 'Manual link',
  status text not null check (status in ('Generated','Cancelled','Accepted')),
  details text not null default '',
  actor text not null,
  at timestamptz not null default now(),
  foreign key (org_id, member_id) references fieldvisit.users(org_id, id) on delete cascade
);
create index invitation_events_member_idx on fieldvisit.invitation_events(org_id, member_id, at desc);
alter table fieldvisit.invitation_events enable row level security;
create policy invitation_events_tenant on fieldvisit.invitation_events
  using (org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer)
  with check (org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer);
do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant select, insert on fieldvisit.invitation_events to fieldvisit_app;
    grant usage, select on sequence fieldvisit.invitation_events_id_seq to fieldvisit_app;
  end if;
end $$;
commit;
