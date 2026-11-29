begin;
create table fieldvisit.platform_admins (
  user_id integer primary key references fieldvisit.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);
create table fieldvisit.platform_access_log (
  id bigint generated always as identity primary key,
  actor_id integer not null references fieldvisit.platform_admins(user_id),
  org_id integer not null references fieldvisit.organizations(id),
  accessed_at timestamptz not null default now()
);
do $$
begin
  if exists (select from pg_roles where rolname='fieldvisit_app') then
    grant select on fieldvisit.platform_admins to fieldvisit_app;
    grant insert on fieldvisit.platform_access_log to fieldvisit_app;
    grant usage on sequence fieldvisit.platform_access_log_id_seq to fieldvisit_app;
  end if;
end $$;
commit;
