begin;

alter table fieldvisit.visit_photos drop constraint if exists visit_photos_mime_check;
alter table fieldvisit.visit_photos drop constraint if exists visit_photos_source_check;
alter table fieldvisit.visit_photos add constraint visit_photos_source_check check (
  source in ('camera', 'gallery', 'signature', 'attachment')
);
alter table fieldvisit.visit_photos add constraint visit_photos_mime_check check (
  mime in (
    'image/jpeg', 'image/png', 'image/webp',
    'application/pdf', 'text/plain', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  )
);

commit;
