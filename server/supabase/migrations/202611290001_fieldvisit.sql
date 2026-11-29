begin;
create schema if not exists fieldvisit;
revoke all on schema fieldvisit from public;
create table fieldvisit.organizations (
  id integer generated always as identity primary key,
  name text not null,
  timezone text not null default 'Asia/Kolkata'
);
create table fieldvisit.users (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id),
  name text not null,
  email text not null unique,
  subject uuid unique,
  role text not null check (role in ('owner','manager','viewer')),
  branch_id integer,
  invitation_hash text unique,
  invitation_expires timestamptz,
  check ((role = 'owner') = (branch_id is null))
);
create table fieldvisit.sessions (
  token text primary key,
  user_id integer not null references fieldvisit.users(id) on delete cascade,
  expires timestamptz not null
);
create table fieldvisit.branches (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id),
  name text not null,
  address text not null default '',
  unique (org_id,id), unique (org_id,name)
);
alter table fieldvisit.users add foreign key (org_id,branch_id) references fieldvisit.branches(org_id,id);
create table fieldvisit.employees (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id),
  branch_id integer not null,
  name text not null,
  email text not null default '',
  phone text not null default '',
  designation text not null default '',
  status text not null default 'Active' check (status in ('Active','Inactive')),
  unique (org_id,id),
  foreign key (org_id,branch_id) references fieldvisit.branches(org_id,id)
);
create table fieldvisit.customers (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id),
  branch_id integer not null,
  name text not null,
  contact text not null default '',
  email text not null default '',
  phone text not null default '',
  status text not null default 'Active' check (status in ('Active','Inactive')),
  unique (org_id,id),
  foreign key (org_id,branch_id) references fieldvisit.branches(org_id,id)
);
create table fieldvisit.locations (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id),
  customer_id integer not null,
  name text not null,
  address text not null,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  radius integer not null default 100 check (radius between 5 and 5000),
  check ((latitude is null) = (longitude is null)),
  unique (org_id,id),
  foreign key (org_id,customer_id) references fieldvisit.customers(org_id,id)
);
create table fieldvisit.workflows (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id),
  name text not null,
  description text not null default '',
  duration integer not null default 60 check (duration between 5 and 1440),
  checklist text not null default '',
  unique (org_id,id), unique (org_id,name)
);
create table fieldvisit.visits (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id),
  branch_id integer not null,
  location_id integer not null,
  employee_id integer not null,
  workflow_id integer not null,
  previous_visit_id integer,
  checklist text not null default '',
  scheduled_at timestamptz not null,
  duration integer not null check (duration between 5 and 1440),
  priority text not null default 'Normal' check (priority in ('Low','Normal','High','Urgent')),
  instructions text not null default '',
  status text not null default 'Scheduled' check (status in ('Scheduled','In progress','Completed','Missed','Cancelled')),
  outcome text not null default '',
  verification text not null default '',
  review text not null default '',
  version integer not null default 1,
  unique (org_id,id),
  foreign key (org_id,branch_id) references fieldvisit.branches(org_id,id),
  foreign key (org_id,location_id) references fieldvisit.locations(org_id,id),
  foreign key (org_id,employee_id) references fieldvisit.employees(org_id,id),
  foreign key (org_id,workflow_id) references fieldvisit.workflows(org_id,id),
  foreign key (org_id,previous_visit_id) references fieldvisit.visits(org_id,id)
);
create table fieldvisit.activity (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id),
  visit_id integer not null,
  actor text not null,
  action text not null,
  details text not null default '',
  at timestamptz not null default now(),
  foreign key (org_id,visit_id) references fieldvisit.visits(org_id,id)
);
create table fieldvisit.followups (
  id integer generated always as identity primary key,
  org_id integer not null references fieldvisit.organizations(id),
  visit_id integer not null,
  action text not null,
  due date not null,
  status text not null default 'Open' check (status in ('Open','In progress','Completed','Cancelled')),
  foreign key (org_id,visit_id) references fieldvisit.visits(org_id,id)
);
create unique index on fieldvisit.visits(org_id,previous_visit_id) where previous_visit_id is not null;
create index on fieldvisit.visits(org_id,branch_id,scheduled_at);
create index on fieldvisit.visits(org_id,employee_id,scheduled_at);
create index on fieldvisit.activity(org_id,visit_id,id);
create index on fieldvisit.followups(org_id,visit_id);
create index on fieldvisit.sessions(expires);

-- Identity and session lookup happens before tenant context exists. These tables are
-- in the private schema and are accessed by the Express authentication repository.
do $$
declare table_name text;
begin
  foreach table_name in array array['branches','employees','customers','locations','workflows','visits','activity','followups']
  loop
    execute format('alter table fieldvisit.%I enable row level security', table_name);
    execute format('alter table fieldvisit.%I force row level security', table_name);
    execute format(
      'create policy tenant_scope on fieldvisit.%I using (org_id = nullif(current_setting(''fieldvisit.org_id'',true),'''')::integer) with check (org_id = nullif(current_setting(''fieldvisit.org_id'',true),'''')::integer)',
      table_name
    );
  end loop;
end $$;
commit;
