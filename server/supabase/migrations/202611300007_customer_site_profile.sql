begin;

alter table fieldvisit.customers
  add column customer_code text check (customer_code ~ '^[A-Z0-9][A-Z0-9_-]{0,29}$'),
  add column category text not null default '' check (char_length(category) <= 60),
  add unique (org_id,customer_code);

alter table fieldvisit.locations
  add column operating_hours text not null default '' check (char_length(operating_hours) <= 300),
  add column status text not null default 'Active' check (status in ('Active','Inactive'));

commit;
