begin;
alter table fieldvisit.billing_invoices
  add column if not exists retry_count integer not null default 0,
  add column if not exists next_retry_at timestamptz,
  add column if not exists last_retry_at timestamptz,
  add column if not exists failure_reason text not null default '';
alter table fieldvisit.billing_invoices
  drop constraint if exists billing_invoices_retry_count_check;
alter table fieldvisit.billing_invoices
  add constraint billing_invoices_retry_count_check check (retry_count between 0 and 3);
create index if not exists billing_invoices_retry_idx on fieldvisit.billing_invoices(status, next_retry_at);
commit;
