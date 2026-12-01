begin;

alter table fieldvisit.users
  add column employee_id integer,
  add unique (org_id, employee_id),
  drop constraint users_role_check,
  add constraint users_role_check check (role in ('owner','manager','viewer','technician')),
  add constraint users_technician_employee_check check ((role = 'technician') = (employee_id is not null)),
  add foreign key (org_id, employee_id) references fieldvisit.employees(org_id, id);

commit;
