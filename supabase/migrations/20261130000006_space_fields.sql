-- Simple by default (fixes.md #2), card fields (#5), defaults per work type (#4).

-- Optional item fields a space shows. Existing spaces keep everything; new spaces start small
-- (createSpace turns points on for scrum spaces only).
alter table spaces add column fields jsonb not null default '{"points": false, "labels": false, "dueDate": false}';
update spaces set fields = '{"points": true, "labels": true, "dueDate": true}';
create or replace function space_fields_valid(f jsonb) returns boolean language sql immutable as $$
  select jsonb_typeof(f) = 'object'
     and coalesce((select bool_and(k in ('points','labels','dueDate') and jsonb_typeof(f -> k) = 'boolean') from jsonb_object_keys(f) k), true)
$$;
alter table spaces add constraint spaces_fields_shape check (space_fields_valid(fields));

-- What a board card shows besides its summary, type and key.
alter table spaces add column card_fields text[] not null default '{epic,priority,points,assignee}';
update spaces set card_fields = '{epic,labels,priority,points,assignee}';
alter table spaces add constraint spaces_card_fields_ok
  check (card_fields <@ array['epic','labels','priority','points','assignee','dueDate']::text[] and cardinality(card_fields) <= 6);

grant update (fields, card_fields) on spaces to authenticated;

-- Values new items of a type start with. Shape is checked in the app (lib/data/pg.ts); size is capped here.
alter table work_types add column defaults jsonb not null default '{}';
alter table work_types add constraint work_types_defaults_size check (jsonb_typeof(defaults) = 'object' and pg_column_size(defaults) < 8192);

-- Effective role of another person in a space, for people who can read that space (null otherwise).
-- Used to apply a type's default assignee only if they can still work there.
create or replace function space_role_of(p_space uuid, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when space_role(p_space) is null then null
    when om.role in ('owner','admin') then 'admin'
    when sm.role is not null then sm.role
    when s.access = 'open' and om.role = 'member' then 'member'
    else null end
  from spaces s
  join org_members om on om.org_id = s.org_id and om.user_id = p_user
  left join space_members sm on sm.space_id = s.id and sm.user_id = p_user
  where s.id = p_space
$$;
