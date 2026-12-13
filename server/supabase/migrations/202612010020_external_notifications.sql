begin;
alter table fieldvisit.notification_jobs
  add column if not exists email_status text not null default 'Skipped',
  add column if not exists email_attempts integer not null default 0,
  add column if not exists email_last_error text not null default '',
  add column if not exists email_delivered_at timestamptz,
  add column if not exists email_next_attempt_at timestamptz;
create index if not exists notification_jobs_email_due_idx on fieldvisit.notification_jobs(email_status, email_next_attempt_at);
commit;
