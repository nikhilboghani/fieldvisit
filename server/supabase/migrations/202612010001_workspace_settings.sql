begin;
alter table fieldvisit.organizations
  add column business_profile jsonb not null default '{}'::jsonb check (jsonb_typeof(business_profile) = 'object'),
  add column role_permissions jsonb not null default '{}'::jsonb check (jsonb_typeof(role_permissions) = 'object'),
  add column default_visit_duration integer not null default 60 check (default_visit_duration between 5 and 1440),
  add column default_geofence_radius integer not null default 100 check (default_geofence_radius between 5 and 5000);
commit;
