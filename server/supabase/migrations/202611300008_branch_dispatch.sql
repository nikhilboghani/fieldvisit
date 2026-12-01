begin;

alter table fieldvisit.branches
  add column branch_code text check (branch_code ~ '^[A-Z0-9][A-Z0-9_-]{0,29}$'),
  add column dispatch_contact_name text not null default '' check (char_length(dispatch_contact_name) <= 150),
  add column dispatch_phone text not null default '' check (char_length(dispatch_phone) <= 40),
  add unique (org_id,branch_code);

commit;
