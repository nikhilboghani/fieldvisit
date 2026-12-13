begin;

alter table fieldvisit.visit_photos
  add column upload_id uuid,
  add constraint visit_photos_upload_unique unique (org_id, visit_id, upload_id);

commit;
