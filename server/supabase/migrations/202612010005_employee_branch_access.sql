begin;
create table fieldvisit.employee_branch_access (
  org_id integer not null,
  employee_id integer not null,
  branch_id integer not null,
  primary key (org_id, employee_id, branch_id),
  foreign key (org_id, employee_id) references fieldvisit.employees(org_id, id) on delete cascade,
  foreign key (org_id, branch_id) references fieldvisit.branches(org_id, id) on delete cascade
);
create index employee_branch_access_branch_idx on fieldvisit.employee_branch_access(org_id, branch_id, employee_id);
insert into fieldvisit.employee_branch_access(org_id, employee_id, branch_id)
  select org_id, id, branch_id from fieldvisit.employees;
alter table fieldvisit.employee_branch_access enable row level security;
create policy employee_branch_access_tenant on fieldvisit.employee_branch_access
  using (org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer)
  with check (org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer);
do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant select, insert, delete on fieldvisit.employee_branch_access to fieldvisit_app;
  end if;
end $$;
commit;
