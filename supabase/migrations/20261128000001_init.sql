-- 0001_init.sql : core schema for the tracker (work items, sprints, boards, people).
-- Target: Postgres 15+ on Supabase (uses auth.users, auth.uid(), RLS).
-- Conventions: uuid ids, timestamptz in UTC, every row reachable from an org_id
-- for tenancy, RLS on every table, on-delete rules chosen explicitly.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ---------------------------------------------------------------------------
-- tenancy: orgs (a "site"), people, membership
-- ---------------------------------------------------------------------------
create table orgs (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 1 and 80),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  plan        text not null default 'free' check (plan in ('free','team','business')),
  seat_limit  int  not null default 10 check (seat_limit > 0),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 80),
  avatar_url   text,
  time_zone    text not null default 'UTC',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table org_members (
  org_id     uuid not null references orgs(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null default 'member' check (role in ('owner','admin','member','guest')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index on org_members (user_id);

create table invites (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references orgs(id) on delete cascade,
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role        text not null default 'member' check (role in ('admin','member','guest')),
  token_hash  text not null unique,              -- sha256 of the emailed token; raw token never stored
  invited_by  uuid references auth.users(id) on delete set null,
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index invites_one_open_per_email on invites (org_id, lower(email)) where accepted_at is null;

-- ---------------------------------------------------------------------------
-- spaces (projects) and their configuration
-- ---------------------------------------------------------------------------
create table spaces (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references orgs(id) on delete cascade,
  key           text not null check (key ~ '^[A-Z][A-Z0-9]{1,9}$'),
  name          text not null check (length(name) between 1 and 80),
  kind          text not null default 'scrum' check (kind in ('scrum','kanban')),
  access        text not null default 'open' check (access in ('open','private')),
  lead_id       uuid references auth.users(id) on delete set null,
  next_number   int  not null default 1,
  enforce_transitions boolean not null default false,
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (org_id, key)
);
create index on spaces (lead_id);

-- explicit per-space roles; for access='open' spaces, org members without a row get 'member'
create table space_members (
  space_id   uuid not null references spaces(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null default 'member' check (role in ('admin','member','viewer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (space_id, user_id)
);
create index on space_members (user_id);

create table work_types (
  id         uuid primary key default gen_random_uuid(),
  space_id   uuid not null references spaces(id) on delete cascade,
  name       text not null check (length(name) between 1 and 40),
  level      smallint not null check (level in (-1,0,1)),   -- 1 epic, 0 story/task/bug, -1 sub-task
  icon       text not null default 'task',
  color      text not null default 'blue',
  position   int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (space_id, name)
);

create table statuses (
  id         uuid primary key default gen_random_uuid(),
  space_id   uuid not null references spaces(id) on delete cascade,
  name       text not null check (length(name) between 1 and 40),
  category   text not null check (category in ('todo','in_progress','done')),
  position   int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (space_id, name)
);

-- only consulted when spaces.enforce_transitions = true; from_status_id null = "from any"
create table transitions (
  id             uuid primary key default gen_random_uuid(),
  space_id       uuid not null references spaces(id) on delete cascade,
  from_status_id uuid references statuses(id) on delete cascade,
  to_status_id   uuid not null references statuses(id) on delete cascade,
  name           text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index transitions_unique on transitions (space_id, coalesce(from_status_id, '00000000-0000-0000-0000-000000000000'::uuid), to_status_id);
create index on transitions (from_status_id);
create index on transitions (to_status_id);

-- ---------------------------------------------------------------------------
-- boards and sprints
-- ---------------------------------------------------------------------------
create table boards (
  id               uuid primary key default gen_random_uuid(),
  space_id         uuid not null references spaces(id) on delete cascade,
  name             text not null check (length(name) between 1 and 80),
  filter_query     text,                         -- extra filter in our own query language; null = whole space
  swimlanes        text not null default 'none' check (swimlanes in ('none','assignee','epic')),
  card_fields      jsonb not null default '["assignee","points","priority"]',
  next_sprint_no   int not null default 1,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index on boards (space_id);

create table board_columns (
  id         uuid primary key default gen_random_uuid(),
  board_id   uuid not null references boards(id) on delete cascade,
  name       text not null check (length(name) between 1 and 40),
  position   int not null,
  wip_min    int check (wip_min >= 0),
  wip_max    int check (wip_max >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (board_id, position) deferrable initially deferred,
  check (wip_min is null or wip_max is null or wip_min <= wip_max)
);

-- a status sits in at most one column per board; unmapped = not on the board
create table column_statuses (
  board_id  uuid not null references boards(id) on delete cascade,
  column_id uuid not null references board_columns(id) on delete cascade,
  status_id uuid not null references statuses(id) on delete cascade,
  primary key (board_id, status_id)
);
create index on column_statuses (column_id);
create index on column_statuses (status_id);

create table sprints (
  id           uuid primary key default gen_random_uuid(),
  board_id     uuid not null references boards(id) on delete cascade,
  name         text not null check (length(name) between 1 and 80),
  goal         text,
  state        text not null default 'future' check (state in ('future','active','closed')),
  start_at     timestamptz,
  end_at       timestamptz,
  completed_at timestamptz,
  position     int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (state = 'future' or (start_at is not null and end_at is not null)),
  check (end_at is null or start_at is null or end_at > start_at),
  check ((state = 'closed') = (completed_at is not null))
);
create index on sprints (board_id, state, position);
-- one active sprint per board (drop this index to allow parallel sprints later)
create unique index one_active_sprint_per_board on sprints (board_id) where state = 'active';

-- ---------------------------------------------------------------------------
-- work items
-- ---------------------------------------------------------------------------
create table work_items (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references orgs(id) on delete cascade,     -- denormalised for RLS + search
  space_id         uuid not null references spaces(id) on delete cascade,
  number           int  not null,                                          -- set by trigger; key = spaces.key || '-' || number
  type_id          uuid not null references work_types(id) on delete restrict,
  status_id        uuid not null references statuses(id) on delete restrict,
  parent_id        uuid references work_items(id) on delete set null,
  sprint_id        uuid references sprints(id) on delete set null,
  summary          text not null check (length(summary) between 1 and 255),
  description      jsonb,                                                  -- editor document
  description_text text not null default '',                               -- plain text written by the app, for search
  priority         smallint not null default 3 check (priority between 1 and 5), -- 1 highest .. 5 lowest
  assignee_id      uuid references auth.users(id) on delete set null,
  reporter_id      uuid references auth.users(id) on delete set null,
  points           numeric(5,1) check (points >= 0),
  start_date       date,
  due_date         date,
  labels           text[] not null default '{}',
  rank             text collate "C" not null,                              -- fractional index, compared bytewise
  flagged          boolean not null default false,
  custom           jsonb not null default '{}',
  resolved_at      timestamptz,
  deleted_at       timestamptz,                                            -- soft delete, purged by job after 30 days
  search           tsvector generated always as (
                     setweight(to_tsvector('simple', coalesce(summary,'')), 'A') ||
                     setweight(to_tsvector('simple', coalesce(description_text,'')), 'B')
                   ) stored,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (space_id, number),
  unique (space_id, rank),
  check (parent_id is null or parent_id <> id),
  check (due_date is null or start_date is null or due_date >= start_date)
);
create index on work_items (org_id);
create index on work_items (type_id);
create index on work_items (status_id);
create index on work_items (parent_id);
create index on work_items (sprint_id, rank);
create index on work_items (assignee_id) where deleted_at is null;
create index on work_items (reporter_id);
create index on work_items (space_id, rank) where deleted_at is null;
create index on work_items (space_id, updated_at desc);
create index on work_items (space_id, due_date) where due_date is not null;
create index work_items_labels on work_items using gin (labels);
create index work_items_search on work_items using gin (search);

-- every sprint an item was ever in, with the outcome; drives sprint report and velocity
create table sprint_items (
  sprint_id      uuid not null references sprints(id) on delete cascade,
  work_item_id   uuid not null references work_items(id) on delete cascade,
  added_at       timestamptz not null default now(),
  added_after_start boolean not null default false,
  removed_at     timestamptz,
  points_at_start numeric(5,1),
  outcome        text check (outcome in ('completed','carried_over','removed')),
  primary key (sprint_id, work_item_id)
);
create index on sprint_items (work_item_id);

create table comments (
  id           uuid primary key default gen_random_uuid(),
  work_item_id uuid not null references work_items(id) on delete cascade,
  author_id    uuid references auth.users(id) on delete set null,
  body         jsonb not null,
  body_text    text not null default '',
  edited_at    timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index on comments (work_item_id, created_at);
create index on comments (author_id);

create table attachments (
  id           uuid primary key default gen_random_uuid(),
  work_item_id uuid not null references work_items(id) on delete cascade,
  uploader_id  uuid references auth.users(id) on delete set null,
  filename     text not null check (length(filename) between 1 and 255),
  mime_type    text not null,
  size_bytes   bigint not null check (size_bytes > 0 and size_bytes <= 104857600), -- 100 MB
  storage_path text not null unique,                                     -- org_id/item_id/uuid
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index on attachments (work_item_id);
create index on attachments (uploader_id);

create table item_links (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('blocks','relates','duplicates','clones')),
  source_id  uuid not null references work_items(id) on delete cascade,   -- source <kind> target
  target_id  uuid not null references work_items(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, source_id, target_id),
  check (source_id <> target_id)
);
create index on item_links (target_id);

create table watchers (
  work_item_id uuid not null references work_items(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (work_item_id, user_id)
);
create index on watchers (user_id);

-- append-only field history; feeds the History tab, burndown and cumulative flow
create table item_events (
  id           bigint generated always as identity primary key,
  work_item_id uuid not null references work_items(id) on delete cascade,
  actor_id     uuid references auth.users(id) on delete set null,
  field        text not null,
  from_value   text,
  to_value     text,
  created_at   timestamptz not null default now()
);
create index on item_events (work_item_id, created_at);
create index on item_events (actor_id);
create index on item_events (field, created_at) where field in ('status','sprint','points');

create table saved_filters (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references orgs(id) on delete cascade,
  owner_id   uuid not null references auth.users(id) on delete cascade,
  name       text not null check (length(name) between 1 and 80),
  query      text not null,
  shared     boolean not null default false,          -- visible to the whole org
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on saved_filters (org_id);
create index on saved_filters (owner_id);

create table notifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  org_id       uuid not null references orgs(id) on delete cascade,
  work_item_id uuid references work_items(id) on delete cascade,
  actor_id     uuid references auth.users(id) on delete set null,
  kind         text not null check (kind in ('mention','assigned','comment','status','sprint')),
  payload      jsonb not null default '{}',
  read_at      timestamptz,
  emailed_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index on notifications (user_id, created_at desc);
create index notifications_unread on notifications (user_id) where read_at is null;
create index notifications_to_email on notifications (created_at) where emailed_at is null;
create index on notifications (org_id);
create index on notifications (work_item_id);
create index on notifications (actor_id);

create table subscriptions (
  org_id                 uuid primary key references orgs(id) on delete cascade,
  stripe_customer_id     text not null unique,
  stripe_subscription_id text unique,
  status                 text not null check (status in ('trialing','active','past_due','canceled','incomplete')),
  seats                  int not null default 1 check (seats > 0),
  current_period_end     timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

-- webhook idempotency
create table stripe_events (
  id          text primary key,             -- Stripe event id
  type        text not null,
  received_at timestamptz not null default now()
);

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['orgs','profiles','org_members','invites','spaces','space_members',
    'work_types','statuses','transitions','boards','board_columns','sprints','work_items',
    'comments','attachments','item_links','saved_filters','subscriptions']
  loop
    execute format('create trigger %I before update on %I for each row execute function set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- access helpers (security definer so policies don't recurse through RLS)
-- ---------------------------------------------------------------------------
create or replace function org_role(p_org uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from org_members where org_id = p_org and user_id = auth.uid()
$$;

-- effective role in a space: 'admin' | 'member' | 'viewer' | null
create or replace function space_role(p_space uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when om.role in ('owner','admin') then 'admin'
    when sm.role is not null then sm.role
    when s.access = 'open' and om.role = 'member' then 'member'
    else null end
  from spaces s
  join org_members om on om.org_id = s.org_id and om.user_id = auth.uid()
  left join space_members sm on sm.space_id = s.id and sm.user_id = auth.uid()
  where s.id = p_space
$$;

create or replace function can_read_space(p_space uuid) returns boolean
language sql stable as $$ select space_role(p_space) is not null $$;
create or replace function can_write_space(p_space uuid) returns boolean
language sql stable as $$ select space_role(p_space) in ('admin','member') $$;
create or replace function can_admin_space(p_space uuid) returns boolean
language sql stable as $$ select space_role(p_space) = 'admin' $$;

create or replace function item_space(p_item uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select space_id from work_items where id = p_item
$$;
create or replace function board_space(p_board uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select space_id from boards where id = p_board
$$;

-- ---------------------------------------------------------------------------
-- work item integrity triggers
-- ---------------------------------------------------------------------------
-- assign the per-space number (row lock on spaces serialises concurrent creates)
create or replace function work_items_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update spaces set next_number = next_number + 1
   where id = new.space_id
   returning next_number - 1, org_id into new.number, new.org_id;
  if new.number is null then raise exception 'space % not found', new.space_id; end if;
  if new.reporter_id is null then new.reporter_id := auth.uid(); end if;
  return new;
end $$;
create trigger work_items_number before insert on work_items
  for each row execute function work_items_before_insert();

-- type/status/parent/sprint must belong to the same space; hierarchy levels must step by one;
-- transitions enforced when the space asks for it
create or replace function work_items_validate() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_level smallint; p_level smallint; p_space uuid; v_cat text;
begin
  select level into v_level from work_types where id = new.type_id and space_id = new.space_id;
  if v_level is null then raise exception 'work type not in space' using errcode = '23514'; end if;

  select category into v_cat from statuses where id = new.status_id and space_id = new.space_id;
  if v_cat is null then raise exception 'status not in space' using errcode = '23514'; end if;

  if new.parent_id is not null then
    select wt.level, wi.space_id into p_level, p_space
      from work_items wi join work_types wt on wt.id = wi.type_id where wi.id = new.parent_id;
    if p_level is distinct from v_level + 1 then
      raise exception 'parent must be one level above (epic > item > sub-task)' using errcode = '23514';
    end if;
    if v_level = -1 and p_space <> new.space_id then
      raise exception 'sub-task must be in its parent''s space' using errcode = '23514';
    end if;
  elsif v_level = -1 then
    raise exception 'sub-task needs a parent' using errcode = '23514';
  end if;

  if new.sprint_id is not null
     and (tg_op = 'INSERT' or new.sprint_id is distinct from old.sprint_id)
     and not exists (
      select 1 from sprints sp join boards b on b.id = sp.board_id
       where sp.id = new.sprint_id and b.space_id = new.space_id and sp.state <> 'closed') then
    raise exception 'sprint not open in this space' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' and new.status_id <> old.status_id then
    if (select enforce_transitions from spaces where id = new.space_id) and not exists (
        select 1 from transitions t where t.space_id = new.space_id and t.to_status_id = new.status_id
           and (t.from_status_id is null or t.from_status_id = old.status_id)) then
      raise exception 'transition not allowed' using errcode = '23514';
    end if;
  end if;

  -- resolution follows the status category
  if v_cat = 'done' and new.resolved_at is null then new.resolved_at := now();
  elsif v_cat <> 'done' then new.resolved_at := null; end if;

  if tg_op = 'UPDATE' and new.space_id <> old.space_id then
    raise exception 'use move_work_item() to change space' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger work_items_validate before insert or update on work_items
  for each row execute function work_items_validate();

-- history + sprint membership bookkeeping
create or replace function work_items_after_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid := auth.uid(); v_state text;
begin
  if tg_op = 'INSERT' then
    insert into item_events (work_item_id, actor_id, field, to_value) values (new.id, a, 'created', new.status_id::text);
    insert into watchers (work_item_id, user_id)
      select new.id, u from unnest(array[new.reporter_id, new.assignee_id]) u where u is not null
      on conflict do nothing;
  else
    if new.status_id   is distinct from old.status_id   then insert into item_events (work_item_id, actor_id, field, from_value, to_value) values (new.id, a, 'status',   old.status_id::text,   new.status_id::text);   end if;
    if new.assignee_id is distinct from old.assignee_id then insert into item_events (work_item_id, actor_id, field, from_value, to_value) values (new.id, a, 'assignee', old.assignee_id::text, new.assignee_id::text);
      if new.assignee_id is not null then insert into watchers values (new.id, new.assignee_id, now()) on conflict do nothing; end if;
    end if;
    if new.sprint_id   is distinct from old.sprint_id   then insert into item_events (work_item_id, actor_id, field, from_value, to_value) values (new.id, a, 'sprint',   old.sprint_id::text,   new.sprint_id::text);   end if;
    if new.points      is distinct from old.points      then insert into item_events (work_item_id, actor_id, field, from_value, to_value) values (new.id, a, 'points',   old.points::text,      new.points::text);      end if;
    if new.summary     is distinct from old.summary     then insert into item_events (work_item_id, actor_id, field, from_value, to_value) values (new.id, a, 'summary',  old.summary,           new.summary);           end if;
    if new.parent_id   is distinct from old.parent_id   then insert into item_events (work_item_id, actor_id, field, from_value, to_value) values (new.id, a, 'parent',   old.parent_id::text,   new.parent_id::text);   end if;
    if new.priority    is distinct from old.priority    then insert into item_events (work_item_id, actor_id, field, from_value, to_value) values (new.id, a, 'priority', old.priority::text,    new.priority::text);    end if;
    if new.due_date    is distinct from old.due_date    then insert into item_events (work_item_id, actor_id, field, from_value, to_value) values (new.id, a, 'due_date', old.due_date::text,    new.due_date::text);    end if;
    if new.description is distinct from old.description then insert into item_events (work_item_id, actor_id, field) values (new.id, a, 'description'); end if;
  end if;

  -- sprint_items: record joins and leaves
  if tg_op = 'UPDATE' and old.sprint_id is not null and new.sprint_id is distinct from old.sprint_id then
    update sprint_items set removed_at = now(), outcome = coalesce(outcome, 'removed')
     where sprint_id = old.sprint_id and work_item_id = new.id and removed_at is null;
  end if;
  if new.sprint_id is not null and (tg_op = 'INSERT' or new.sprint_id is distinct from old.sprint_id) then
    select state into v_state from sprints where id = new.sprint_id;
    insert into sprint_items (sprint_id, work_item_id, added_after_start, points_at_start)
      values (new.sprint_id, new.id, v_state = 'active', case when v_state = 'active' then new.points end)
      on conflict (sprint_id, work_item_id) do update set removed_at = null, outcome = null;
  end if;
  return null;
end $$;
create trigger work_items_after_write after insert or update on work_items
  for each row execute function work_items_after_write();

-- ---------------------------------------------------------------------------
-- sprint lifecycle (one transaction each, called via RPC)
-- ---------------------------------------------------------------------------
create or replace function start_sprint(p_sprint uuid, p_name text, p_goal text, p_start timestamptz, p_end timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare v_space uuid;
begin
  select b.space_id into v_space from sprints s join boards b on b.id = s.board_id where s.id = p_sprint and s.state = 'future' for update of s;
  if v_space is null then raise exception 'sprint not found or not future'; end if;
  if not can_admin_space(v_space) then raise exception 'only space admins can start sprints' using errcode = '42501'; end if;
  update sprints set state = 'active', name = coalesce(p_name, name), goal = p_goal, start_at = p_start, end_at = p_end where id = p_sprint;
  update sprint_items si set points_at_start = wi.points, added_after_start = false
    from work_items wi where wi.id = si.work_item_id and si.sprint_id = p_sprint and si.removed_at is null;
end $$;

-- "complete" = status category done (deliberately NOT "right-most column": a known pain point in the original)
-- p_dest: 'backlog' | 'new' | a future sprint id as text
create or replace function complete_sprint(p_sprint uuid, p_dest text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_board uuid; v_space uuid; v_target uuid; v_done int; v_open int; v_blocked text[];
begin
  select s.board_id, b.space_id into v_board, v_space
    from sprints s join boards b on b.id = s.board_id where s.id = p_sprint and s.state = 'active' for update of s;
  if v_board is null then raise exception 'sprint not active'; end if;
  if not can_admin_space(v_space) then raise exception 'only space admins can complete sprints' using errcode = '42501'; end if;

  -- open sub-tasks under a done parent block completion (mirrors the original's rule)
  select array_agg(distinct sp.key || '-' || p.number) into v_blocked
    from work_items p
    join statuses ps on ps.id = p.status_id and ps.category = 'done'
    join work_items c on c.parent_id = p.id and c.deleted_at is null
    join statuses cs on cs.id = c.status_id and cs.category <> 'done'
    join spaces sp on sp.id = p.space_id
   where p.sprint_id = p_sprint and p.deleted_at is null;
  if v_blocked is not null then
    raise exception 'open sub-tasks under done items: %', array_to_string(v_blocked, ', ') using errcode = '23514';
  end if;

  if p_dest = 'new' then
    insert into sprints (board_id, name, position)
      select v_board, sp.key || ' Sprint ' || b.next_sprint_no, coalesce((select max(position)+1 from sprints where board_id = v_board), 0)
        from boards b join spaces sp on sp.id = b.space_id where b.id = v_board
      returning id into v_target;
    update boards set next_sprint_no = next_sprint_no + 1 where id = v_board;
  elsif p_dest <> 'backlog' then
    select id into v_target from sprints where id = p_dest::uuid and board_id = v_board and state = 'future';
    if v_target is null then raise exception 'destination sprint must be a future sprint on this board'; end if;
  end if;

  update sprint_items si set outcome = case when st.category = 'done' then 'completed' else 'carried_over' end
    from work_items wi join statuses st on st.id = wi.status_id
   where si.sprint_id = p_sprint and si.work_item_id = wi.id and si.removed_at is null;
  get diagnostics v_done = row_count;

  -- move open items; the after-write trigger would mark them 'removed', so keep 'carried_over'
  update work_items wi set sprint_id = v_target
    from statuses st
   where wi.sprint_id = p_sprint and st.id = wi.status_id and st.category <> 'done';
  get diagnostics v_open = row_count;
  update sprint_items set outcome = 'carried_over' where sprint_id = p_sprint and outcome = 'removed'
     and work_item_id in (select id from work_items where sprint_id is distinct from p_sprint);

  update sprints set state = 'closed', completed_at = now() where id = p_sprint;
  return jsonb_build_object('completed', v_done - v_open, 'carried_over', v_open, 'destination', coalesce(v_target::text, 'backlog'));
end $$;

-- ---------------------------------------------------------------------------
-- new space bootstrap: default types, statuses, board, columns, first sprint
-- ---------------------------------------------------------------------------
create or replace function create_space(p_org uuid, p_key text, p_name text, p_kind text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_space uuid; v_board uuid; s_todo uuid; s_prog uuid; s_done uuid; c1 uuid; c2 uuid; c3 uuid;
begin
  if org_role(p_org) not in ('owner','admin','member') then raise exception 'not a member of this org' using errcode = '42501'; end if;
  insert into spaces (org_id, key, name, kind, lead_id) values (p_org, upper(p_key), p_name, p_kind, auth.uid()) returning id into v_space;
  insert into space_members (space_id, user_id, role) values (v_space, auth.uid(), 'admin');
  insert into work_types (space_id, name, level, icon, color, position) values
    (v_space,'Epic',1,'epic','purple',0),(v_space,'Story',0,'story','green',1),
    (v_space,'Task',0,'task','blue',2),(v_space,'Bug',0,'bug','red',3),(v_space,'Sub-task',-1,'subtask','blue',4);
  insert into statuses (space_id, name, category, position) values (v_space,'To Do','todo',0) returning id into s_todo;
  insert into statuses (space_id, name, category, position) values (v_space,'In Progress','in_progress',1) returning id into s_prog;
  insert into statuses (space_id, name, category, position) values (v_space,'Done','done',2) returning id into s_done;
  insert into boards (space_id, name) values (v_space, upper(p_key) || ' board') returning id into v_board;
  insert into board_columns (board_id, name, position) values (v_board,'To Do',0) returning id into c1;
  insert into board_columns (board_id, name, position) values (v_board,'In Progress',1) returning id into c2;
  insert into board_columns (board_id, name, position) values (v_board,'Done',2) returning id into c3;
  insert into column_statuses values (v_board,c1,s_todo),(v_board,c2,s_prog),(v_board,c3,s_done);
  if p_kind = 'scrum' then
    insert into sprints (board_id, name) values (v_board, upper(p_key) || ' Sprint 1');
    update boards set next_sprint_no = 2 where id = v_board;
  end if;
  return v_space;
end $$;

-- ---------------------------------------------------------------------------
-- row level security
-- ---------------------------------------------------------------------------
alter table orgs            enable row level security;
alter table profiles        enable row level security;
alter table org_members     enable row level security;
alter table invites         enable row level security;
alter table spaces          enable row level security;
alter table space_members   enable row level security;
alter table work_types      enable row level security;
alter table statuses        enable row level security;
alter table transitions     enable row level security;
alter table boards          enable row level security;
alter table board_columns   enable row level security;
alter table column_statuses enable row level security;
alter table sprints         enable row level security;
alter table work_items      enable row level security;
alter table sprint_items    enable row level security;
alter table comments        enable row level security;
alter table attachments     enable row level security;
alter table item_links      enable row level security;
alter table watchers        enable row level security;
alter table item_events     enable row level security;
alter table saved_filters   enable row level security;
alter table notifications   enable row level security;
alter table subscriptions   enable row level security;
alter table stripe_events   enable row level security;   -- no policies: service role only

-- orgs: members read; owners/admins update; creation goes through the server (service role)
create policy orgs_read   on orgs for select using (org_role(id) is not null);
create policy orgs_update on orgs for update using (org_role(id) in ('owner','admin'));

-- profiles: anyone sharing an org can read; you edit your own
create policy profiles_read on profiles for select using (
  id = auth.uid() or exists (select 1 from org_members a join org_members b on a.org_id = b.org_id
                              where a.user_id = auth.uid() and b.user_id = profiles.id));
create policy profiles_write on profiles for all using (id = auth.uid()) with check (id = auth.uid());

create policy org_members_read  on org_members for select using (org_role(org_id) is not null);
create policy org_members_admin on org_members for all using (org_role(org_id) in ('owner','admin'))
  with check (org_role(org_id) in ('owner','admin') and role <> 'owner');

create policy invites_admin on invites for all using (org_role(org_id) in ('owner','admin'))
  with check (org_role(org_id) in ('owner','admin'));

create policy spaces_read   on spaces for select using (can_read_space(id));
create policy spaces_update on spaces for update using (can_admin_space(id));
create policy spaces_delete on spaces for delete using (org_role(org_id) in ('owner','admin'));

create policy space_members_read  on space_members for select using (can_read_space(space_id));
create policy space_members_admin on space_members for all using (can_admin_space(space_id)) with check (can_admin_space(space_id));

-- space configuration: read for readers, write for space admins
create policy work_types_read  on work_types  for select using (can_read_space(space_id));
create policy work_types_admin on work_types  for all using (can_admin_space(space_id)) with check (can_admin_space(space_id));
create policy statuses_read    on statuses    for select using (can_read_space(space_id));
create policy statuses_admin   on statuses    for all using (can_admin_space(space_id)) with check (can_admin_space(space_id));
create policy transitions_read  on transitions for select using (can_read_space(space_id));
create policy transitions_admin on transitions for all using (can_admin_space(space_id)) with check (can_admin_space(space_id));
create policy boards_read      on boards      for select using (can_read_space(space_id));
create policy boards_admin     on boards      for all using (can_admin_space(space_id)) with check (can_admin_space(space_id));
create policy board_columns_read  on board_columns for select using (can_read_space(board_space(board_id)));
create policy board_columns_admin on board_columns for all using (can_admin_space(board_space(board_id))) with check (can_admin_space(board_space(board_id)));
create policy column_statuses_read  on column_statuses for select using (can_read_space(board_space(board_id)));
create policy column_statuses_admin on column_statuses for all using (can_admin_space(board_space(board_id))) with check (can_admin_space(board_space(board_id)));

-- sprints: members create/edit future sprints; start/complete only via the admin-checked functions
create policy sprints_read   on sprints for select using (can_read_space(board_space(board_id)));
create policy sprints_insert on sprints for insert with check (can_write_space(board_space(board_id)) and state = 'future');
create policy sprints_update on sprints for update using (can_write_space(board_space(board_id)) and state <> 'closed')
  with check (can_write_space(board_space(board_id)) and state <> 'closed');
create policy sprints_delete on sprints for delete using (can_admin_space(board_space(board_id)) and state = 'future');

-- work items: readers read; members create and edit; delete is soft (update deleted_at)
create policy work_items_read   on work_items for select using (can_read_space(space_id) and deleted_at is null);
create policy work_items_insert on work_items for insert with check (can_write_space(space_id));
create policy work_items_update on work_items for update using (can_write_space(space_id)) with check (can_write_space(space_id));

create policy sprint_items_read on sprint_items for select using (can_read_space(item_space(work_item_id)));

create policy comments_read   on comments for select using (can_read_space(item_space(work_item_id)));
create policy comments_insert on comments for insert with check (can_write_space(item_space(work_item_id)) and author_id = auth.uid());
create policy comments_update on comments for update using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy comments_delete on comments for delete using (author_id = auth.uid() or can_admin_space(item_space(work_item_id)));

create policy attachments_read   on attachments for select using (can_read_space(item_space(work_item_id)));
create policy attachments_insert on attachments for insert with check (can_write_space(item_space(work_item_id)) and uploader_id = auth.uid());
create policy attachments_delete on attachments for delete using (uploader_id = auth.uid() or can_admin_space(item_space(work_item_id)));

create policy item_links_read  on item_links for select using (can_read_space(item_space(source_id)) and can_read_space(item_space(target_id)));
create policy item_links_write on item_links for all using (can_write_space(item_space(source_id)))
  with check (can_write_space(item_space(source_id)) and can_read_space(item_space(target_id)));

create policy watchers_read  on watchers for select using (can_read_space(item_space(work_item_id)));
create policy watchers_self  on watchers for insert with check (user_id = auth.uid() and can_read_space(item_space(work_item_id)));
create policy watchers_unself on watchers for delete using (user_id = auth.uid());

create policy item_events_read on item_events for select using (can_read_space(item_space(work_item_id)));

create policy saved_filters_read  on saved_filters for select using (owner_id = auth.uid() or (shared and org_role(org_id) is not null));
create policy saved_filters_write on saved_filters for all using (owner_id = auth.uid()) with check (owner_id = auth.uid() and org_role(org_id) is not null);

create policy notifications_own on notifications for select using (user_id = auth.uid());
create policy notifications_mark_read on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy subscriptions_read on subscriptions for select using (org_role(org_id) in ('owner','admin'));

-- realtime: board/backlog subscribe to work_items filtered by space_id (RLS applies to the stream)
-- run on Supabase: alter publication supabase_realtime add table work_items, sprints, comments, notifications;
