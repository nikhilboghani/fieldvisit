begin;

alter table fieldvisit.workflows add column requires_photo boolean not null default false;
alter table fieldvisit.visits add column requires_photo boolean not null default false;
alter table fieldvisit.workflows add column requires_signature boolean not null default false;
alter table fieldvisit.visits add column requires_signature boolean not null default false;

create table fieldvisit.visit_photos (
  id integer generated always as identity primary key,
  org_id integer not null,
  visit_id integer not null,
  source text not null check (source in ('camera','gallery','signature')),
  mime text not null check (mime in ('image/jpeg','image/png','image/webp')),
  content bytea not null check (octet_length(content) between 1 and 5242880),
  check (source <> 'signature' or mime = 'image/png'),
  created_at timestamptz not null default now(),
  foreign key (org_id,visit_id) references fieldvisit.visits(org_id,id)
);
create index on fieldvisit.visit_photos(org_id,visit_id,id);
alter table fieldvisit.visit_photos enable row level security;
create policy visit_photos_tenant on fieldvisit.visit_photos using (
  org_id = nullif(current_setting('fieldvisit.org_id', true), '')::integer
);

do $$ begin
  if exists (select from pg_roles where rolname = 'fieldvisit_app') then
    grant select, insert, delete on fieldvisit.visit_photos to fieldvisit_app;
    grant usage, select on sequence fieldvisit.visit_photos_id_seq to fieldvisit_app;
  end if;
end $$;

commit;
