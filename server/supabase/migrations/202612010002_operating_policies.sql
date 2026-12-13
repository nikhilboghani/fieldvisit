begin;
alter table fieldvisit.organizations
  add column working_days jsonb not null default '["Mon","Tue","Wed","Thu","Fri"]'::jsonb
    check (jsonb_typeof(working_days) = 'array'),
  add column working_hours jsonb not null default '{"start":"09:00","end":"18:00"}'::jsonb
    check (jsonb_typeof(working_hours) = 'object'),
  add column early_checkin_minutes integer not null default 30
    check (early_checkin_minutes between 0 and 1440),
  add column late_grace_minutes integer not null default 15
    check (late_grace_minutes between 0 and 1440),
  add column approval_policy text not null default 'Manager review'
    check (approval_policy in ('Automatic approval', 'Manager review')),
  add column evidence_retention_days integer not null default 365
    check (evidence_retention_days between 1 and 36500);
commit;
