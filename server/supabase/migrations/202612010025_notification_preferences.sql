begin;
alter table fieldvisit.organizations
  add column if not exists notification_preferences jsonb not null default '{"assignment":true,"review":true,"reschedule":true,"reminder":true,"followup":true}'::jsonb
  check (jsonb_typeof(notification_preferences) = 'object');
commit;
