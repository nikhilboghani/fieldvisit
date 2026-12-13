begin;

create table fieldvisit.visit_assignees (
  org_id integer not null,
  visit_id integer not null,
  employee_id integer not null,
  created_at timestamptz not null default now(),
  primary key (org_id,visit_id,employee_id),
  foreign key (org_id,visit_id) references fieldvisit.visits(org_id,id) on delete cascade,
  foreign key (org_id,employee_id) references fieldvisit.employees(org_id,id) on delete no action
);
create index visit_assignees_employee_visit on fieldvisit.visit_assignees(org_id,employee_id,visit_id);
alter table fieldvisit.visit_assignees enable row level security;
create policy visit_assignees_tenant on fieldvisit.visit_assignees using (
  org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer
);
do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant select, insert, delete on fieldvisit.visit_assignees to fieldvisit_app;
  end if;
end $$;

commit;
