begin;

alter table fieldvisit.employees
  add column employee_code text,
  add constraint employees_employee_code_format check (employee_code ~ '^[A-Z0-9][A-Z0-9_-]{0,29}$'),
  add unique (org_id, employee_code);

alter table fieldvisit.locations
  add column site_contact_name text not null default '',
  add column site_contact_phone text not null default '',
  add column arrival_instructions text not null default '',
  add constraint locations_site_contact_name_length check (char_length(site_contact_name) <= 150),
  add constraint locations_site_contact_phone_length check (char_length(site_contact_phone) <= 40),
  add constraint locations_arrival_instructions_length check (char_length(arrival_instructions) <= 1500);

alter table fieldvisit.visits
  add column work_order_reference text not null default '',
  add constraint visits_work_order_reference_length check (char_length(work_order_reference) <= 80);

commit;
