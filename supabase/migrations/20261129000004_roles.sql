-- 0004: role management rules, enforced in the database.
-- Found while building the roles screen: org_members_admin let any admin update or delete ANY
-- membership row, including the owner's (demote or remove the owner through the REST API).

drop policy if exists org_members_admin on org_members;
-- admins and owners manage non-owner rows; only owners touch owner rows
create policy org_members_insert on org_members for insert
  with check (org_role(org_id) in ('owner','admin') and role <> 'owner');
create policy org_members_update on org_members for update
  using (org_role(org_id) = 'owner' or (org_role(org_id) = 'admin' and role <> 'owner'))
  with check (role <> 'owner' or org_role(org_id) = 'owner');
create policy org_members_delete on org_members for delete
  using (user_id = auth.uid() or org_role(org_id) = 'owner' or (org_role(org_id) = 'admin' and role <> 'owner'));

-- a team always keeps at least one owner (except when the team itself is being deleted)
create or replace function org_members_keep_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner')
     and exists (select 1 from orgs where id = old.org_id)
     and not exists (select 1 from org_members where org_id = old.org_id and role = 'owner' and user_id <> old.user_id) then
    raise exception 'a team needs at least one owner' using errcode = '23514';
  end if;
  return coalesce(new, old);
end $$;
create trigger org_members_keep_owner before update or delete on org_members
  for each row execute function org_members_keep_owner();

-- leaving or being removed from a team also removes explicit space roles in it
create or replace function org_members_cleanup_spaces() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from space_members sm using spaces s
   where s.id = sm.space_id and s.org_id = old.org_id and sm.user_id = old.user_id;
  return null;
end $$;
create trigger org_members_cleanup_spaces after delete on org_members
  for each row execute function org_members_cleanup_spaces();

-- ownership transfer: the only way to create another owner
create or replace function transfer_ownership(p_org uuid, p_to uuid, p_keep_owner boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if org_role(p_org) <> 'owner' then raise exception 'only owners can transfer ownership' using errcode = '42501'; end if;
  if not exists (select 1 from org_members where org_id = p_org and user_id = p_to and role <> 'guest') then
    raise exception 'new owner must be a member of the team' using errcode = '23514';
  end if;
  update org_members set role = 'owner' where org_id = p_org and user_id = p_to;
  if not p_keep_owner then update org_members set role = 'admin' where org_id = p_org and user_id = auth.uid(); end if;
end $$;

-- space members may only be people in the space's team
create or replace function space_members_same_org() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from org_members om join spaces s on s.org_id = om.org_id where s.id = new.space_id and om.user_id = new.user_id) then
    raise exception 'that person is not in this team' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger space_members_same_org before insert or update on space_members
  for each row execute function space_members_same_org();
