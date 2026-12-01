begin;

create table fieldvisit.visit_notifications (
  id integer generated always as identity primary key,
  org_id integer not null,
  visit_id integer not null,
  recipient_id integer not null references fieldvisit.users(id),
  message text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  foreign key (org_id,visit_id) references fieldvisit.visits(org_id,id)
);
create index on fieldvisit.visit_notifications(org_id,recipient_id,id desc);
create index visit_notifications_unread_idx on fieldvisit.visit_notifications(org_id,recipient_id) where read_at is null;
alter table fieldvisit.visit_notifications enable row level security;
create policy visit_notifications_tenant on fieldvisit.visit_notifications using (
  org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer
);

do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant select, insert, update on fieldvisit.visit_notifications to fieldvisit_app;
    grant usage, select on sequence fieldvisit.visit_notifications_id_seq to fieldvisit_app;
  end if;
end $$;

commit;
