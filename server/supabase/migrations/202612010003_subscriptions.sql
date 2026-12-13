begin;
alter table fieldvisit.organizations
  add column subscription_plan text not null default 'starter'
    check (subscription_plan in ('starter', 'growth', 'scale')),
  add column subscription_status text not null default 'trialing'
    check (subscription_status in ('trialing', 'active', 'past_due', 'suspended', 'cancelled')),
  add column trial_ends_at timestamptz,
  add column subscription_renews_at timestamptz;

update fieldvisit.organizations
set trial_ends_at = coalesce(trial_ends_at, now() + interval '14 days')
where subscription_status = 'trialing';
commit;
