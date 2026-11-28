-- 0002: hardening found when reviewing 0001 against Supabase's public REST API, plus
-- what the app needs for email retries, rate limits and soft delete.

-- ---------------------------------------------------------------------------
-- 1. Column-level write grants. RLS decides WHICH rows; these decide WHICH COLUMNS.
--    Without them an org admin could PATCH orgs.plan / seat_limit, and members could
--    rewrite item numbers or sprint state straight through the REST API.
-- ---------------------------------------------------------------------------
revoke update on orgs, spaces, sprints, work_items, comments from authenticated, anon;
grant update (name) on orgs to authenticated;
grant update (name, access, lead_id, enforce_transitions, archived_at) on spaces to authenticated;
grant update (name, goal, position) on sprints to authenticated;
grant update (type_id, status_id, parent_id, sprint_id, summary, description, description_text, priority,
              assignee_id, points, start_date, due_date, labels, rank, flagged, custom) on work_items to authenticated;
grant update (body, body_text, edited_at) on comments to authenticated;
-- nothing in public is for signed-out visitors
revoke all on all tables in schema public from anon;

-- ---------------------------------------------------------------------------
-- 2. Sprint state only changes inside start_sprint() / complete_sprint().
-- ---------------------------------------------------------------------------
create or replace function sprints_guard_state() returns trigger
language plpgsql as $$
begin
  if new.state is distinct from old.state and coalesce(current_setting('app.sprint_rpc', true), '') <> 'on' then
    raise exception 'sprint state changes go through start_sprint/complete_sprint' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger sprints_guard_state before update on sprints for each row execute function sprints_guard_state();

-- re-create the RPCs so they set the flag for their own transaction
create or replace function start_sprint(p_sprint uuid, p_name text, p_goal text, p_start timestamptz, p_end timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare v_space uuid;
begin
  select b.space_id into v_space from sprints s join boards b on b.id = s.board_id where s.id = p_sprint and s.state = 'future' for update of s;
  if v_space is null then raise exception 'sprint not found or not future'; end if;
  if not can_admin_space(v_space) then raise exception 'only space admins can start sprints' using errcode = '42501'; end if;
  perform set_config('app.sprint_rpc', 'on', true);
  update sprints set state = 'active', name = coalesce(p_name, name), goal = p_goal, start_at = p_start, end_at = p_end where id = p_sprint;
  perform set_config('app.sprint_rpc', 'off', true);
  update sprint_items si set points_at_start = wi.points, added_after_start = false
    from work_items wi where wi.id = si.work_item_id and si.sprint_id = p_sprint and si.removed_at is null;
end $$;

-- complete_sprint from 0001, with the flag set around its state change
create or replace function complete_sprint(p_sprint uuid, p_dest text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_board uuid; v_space uuid; v_target uuid; v_done int; v_open int; v_blocked text[];
begin
  select s.board_id, b.space_id into v_board, v_space
    from sprints s join boards b on b.id = s.board_id where s.id = p_sprint and s.state = 'active' for update of s;
  if v_board is null then raise exception 'sprint not active'; end if;
  if not can_admin_space(v_space) then raise exception 'only space admins can complete sprints' using errcode = '42501'; end if;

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

  update work_items wi set sprint_id = v_target
    from statuses st
   where wi.sprint_id = p_sprint and st.id = wi.status_id and st.category <> 'done' and wi.deleted_at is null;
  get diagnostics v_open = row_count;

  perform set_config('app.sprint_rpc', 'on', true);
  update sprints set state = 'closed', completed_at = now() where id = p_sprint;
  perform set_config('app.sprint_rpc', 'off', true);
  return jsonb_build_object('completed', v_done - v_open, 'carried_over', v_open, 'destination', coalesce(v_target::text, 'backlog'));
end $$;

-- ---------------------------------------------------------------------------
-- 3. Soft delete / restore. The read policy hides deleted rows, so a plain UPDATE
--    can't find them again; these functions check write access themselves.
-- ---------------------------------------------------------------------------
create or replace function set_work_item_deleted(p_item uuid, p_deleted boolean)
returns text language plpgsql security definer set search_path = public as $$
declare v_space uuid; v_key text;
begin
  select wi.space_id, sp.key || '-' || wi.number into v_space, v_key
    from work_items wi join spaces sp on sp.id = wi.space_id where wi.id = p_item;
  if v_space is null then raise exception 'item not found' using errcode = 'P0002'; end if;
  if not can_write_space(v_space) then raise exception 'not allowed' using errcode = '42501'; end if;
  update work_items set deleted_at = case when p_deleted then now() else null end
   where id = p_item or (parent_id = p_item and type_id in (select id from work_types where level = -1));
  insert into item_events (work_item_id, actor_id, field) values (p_item, auth.uid(), case when p_deleted then 'deleted' else 'restored' end);
  return v_key;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Sub-tasks follow their parent into and out of sprints.
-- ---------------------------------------------------------------------------
create or replace function work_items_subtasks_follow() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.sprint_id is distinct from old.sprint_id
     and (select level from work_types where id = new.type_id) = 0 then
    update work_items set sprint_id = new.sprint_id
     where parent_id = new.id and deleted_at is null and sprint_id is distinct from new.sprint_id;
  end if;
  return null;
end $$;
create trigger work_items_subtasks_follow after update of sprint_id on work_items
  for each row execute function work_items_subtasks_follow();

-- ---------------------------------------------------------------------------
-- 5. Rate limits (fixed window, per signed-in user). The caller can't spoof the key.
-- ---------------------------------------------------------------------------
create table rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (key, window_start)
);
alter table rate_limits enable row level security;   -- no policies: only the function touches it
create index on rate_limits (window_start);

create or replace function hit_rate_limit(p_scope text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_key text := p_scope || ':' || coalesce(auth.uid()::text, 'anon');
        v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
        v_hits int;
begin
  insert into rate_limits (key, window_start, hits) values (v_key, v_start, 1)
    on conflict (key, window_start) do update set hits = rate_limits.hits + 1
    returning hits into v_hits;
  return v_hits <= p_limit;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Email delivery: retries and a dead-letter log.
-- ---------------------------------------------------------------------------
alter table notifications
  add column email_attempts int not null default 0,
  add column email_last_error text,
  add column email_dead_at timestamptz;
drop index if exists notifications_to_email;
create index notifications_to_email on notifications (created_at) where emailed_at is null and email_dead_at is null;

create table job_failures (
  id         bigint generated always as identity primary key,
  job        text not null,
  ref        text,
  payload    jsonb not null default '{}',
  error      text not null,
  created_at timestamptz not null default now()
);
alter table job_failures enable row level security;  -- service role only
create index on job_failures (job, created_at desc);

-- per-user email preference (one switch for now)
alter table profiles add column email_notifications boolean not null default true;

-- ---------------------------------------------------------------------------
-- 7. Profiles: created for every new auth user (Supabase calls this on sign-up).
-- ---------------------------------------------------------------------------
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ---------------------------------------------------------------------------
-- 8. Email on profiles (teammates see each other's work email on the People page),
--    kept in sync with auth.users.
-- ---------------------------------------------------------------------------
alter table profiles add column email text;
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, email)
  values (new.id, coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)), new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
create or replace function handle_user_email_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;
create trigger on_auth_user_email_changed after update of email on auth.users for each row execute function handle_user_email_change();
-- profiles: users may edit their own name/avatar/zone/prefs, never email or id
revoke update on profiles from authenticated;
grant update (display_name, avatar_url, time_zone, email_notifications) on profiles to authenticated;
