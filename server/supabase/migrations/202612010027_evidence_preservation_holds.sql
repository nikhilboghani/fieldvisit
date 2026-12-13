begin;

create table if not exists fieldvisit.evidence_preservation_holds (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id) on delete cascade,
  visit_id integer not null,
  placed_by integer not null,
  released_by integer,
  reason text not null check (char_length(reason) between 1 and 1200),
  status text not null default 'Active' check (status in ('Active','Released')),
  placed_at timestamptz not null default now(),
  released_at timestamptz,
  foreign key (org_id,visit_id) references fieldvisit.visits(org_id,id) on delete cascade,
  foreign key (org_id,placed_by) references fieldvisit.users(org_id,id),
  foreign key (org_id,released_by) references fieldvisit.users(org_id,id)
);
create unique index if not exists evidence_preservation_holds_active_visit
  on fieldvisit.evidence_preservation_holds(org_id,visit_id) where status = 'Active';
create index if not exists evidence_preservation_holds_org_status
  on fieldvisit.evidence_preservation_holds(org_id,status,placed_at desc);
alter table fieldvisit.evidence_preservation_holds enable row level security;
create policy evidence_preservation_holds_tenant on fieldvisit.evidence_preservation_holds
  using (org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer)
  with check (org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer);

do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant select, insert, update, delete on fieldvisit.evidence_preservation_holds to fieldvisit_app;
    grant usage, select on sequence fieldvisit.evidence_preservation_holds_id_seq to fieldvisit_app;
  end if;
end $$;

commit;
