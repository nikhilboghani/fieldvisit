begin;
create table fieldvisit.customer_imports (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id) on delete cascade,
  requested_by integer references fieldvisit.users(id) on delete set null,
  branch_id integer not null,
  status text not null default 'Preview' check (status in ('Preview','Completed','Failed')),
  imported_count integer not null default 0 check (imported_count >= 0),
  failed_count integer not null default 0 check (failed_count >= 0),
  rows jsonb not null default '[]'::jsonb check (jsonb_typeof(rows) = 'array'),
  created_at timestamptz not null default now(),
  foreign key (org_id, requested_by) references fieldvisit.users(org_id, id) on delete set null,
  foreign key (org_id, branch_id) references fieldvisit.branches(org_id, id) on delete no action
);
create index customer_imports_org_created_idx on fieldvisit.customer_imports(org_id, created_at desc);
alter table fieldvisit.customer_imports enable row level security;
create policy customer_imports_tenant on fieldvisit.customer_imports using (
  org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer
) with check (
  org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer
);
do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant select, insert, update, delete on fieldvisit.customer_imports to fieldvisit_app;
    grant usage, select on sequence fieldvisit.customer_imports_id_seq to fieldvisit_app;
  end if;
end $$;
commit;
