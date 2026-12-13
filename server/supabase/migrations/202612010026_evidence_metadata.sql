begin;

alter table fieldvisit.visit_photos
  add column sha256 text not null default '',
  add column captured_at timestamptz;

commit;
