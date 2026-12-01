begin;

alter table fieldvisit.users
  drop constraint users_technician_employee_check,
  add constraint users_employee_access_check check (
    (role <> 'technician' or employee_id is not null) and
    (employee_id is null or role in ('owner', 'technician'))
  );

alter table fieldvisit.visits
  add column execution jsonb not null default '{}'::jsonb
  check (jsonb_typeof(execution) = 'object');

commit;
