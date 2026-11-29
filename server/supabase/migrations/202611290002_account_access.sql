begin;
alter table fieldvisit.users add column disabled_at timestamptz;
create index sessions_user_id_idx on fieldvisit.sessions(user_id);
commit;
