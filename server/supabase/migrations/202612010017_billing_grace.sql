begin;
alter table fieldvisit.organizations
  add column if not exists billing_grace_days integer not null default 7,
  add column if not exists subscription_past_due_at timestamptz;
alter table fieldvisit.organizations
  drop constraint if exists organizations_billing_grace_days_check;
alter table fieldvisit.organizations
  add constraint organizations_billing_grace_days_check check (billing_grace_days between 0 and 90);
commit;
