begin;

alter table fieldvisit.workflows
  add column checklist_items jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist_items) = 'array'),
  add column default_priority text not null default 'Normal' check (default_priority in ('Low','Normal','High','Urgent')),
  add column default_instructions text not null default '';

alter table fieldvisit.visits
  add column checklist_items jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist_items) = 'array'),
  add column checklist_exception boolean not null default false;

commit;
