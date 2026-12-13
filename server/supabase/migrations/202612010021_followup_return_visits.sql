begin;

alter table fieldvisit.followups
  add column return_visit_id integer,
  add constraint followups_return_visit_fk foreign key (org_id, return_visit_id)
    references fieldvisit.visits(org_id, id),
  add constraint followups_return_visit_unique unique (org_id, return_visit_id),
  add constraint followups_distinct_return_visit check (return_visit_id <> visit_id);

commit;
