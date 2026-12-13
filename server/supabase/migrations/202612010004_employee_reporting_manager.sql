begin;
alter table fieldvisit.users add constraint users_org_id_id_key unique (org_id, id);
alter table fieldvisit.employees
  add column reporting_manager_id integer,
  add constraint employees_reporting_manager_fk
    foreign key (org_id, reporting_manager_id)
    references fieldvisit.users(org_id, id)
    on delete set null;
alter table fieldvisit.employees
  add constraint employees_reporting_manager_not_self
    check (reporting_manager_id is null or reporting_manager_id <> id);
create index employees_reporting_manager_idx on fieldvisit.employees(org_id, reporting_manager_id);
commit;
