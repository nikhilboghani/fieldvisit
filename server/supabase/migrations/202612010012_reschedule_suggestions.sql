begin;
alter table fieldvisit.visit_reschedule_requests drop constraint if exists visit_reschedule_requests_status_check;
alter table fieldvisit.visit_reschedule_requests add constraint visit_reschedule_requests_status_check check (status in ('Pending','Suggested','Approved','Rejected','Cancelled'));
commit;
