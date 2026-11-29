-- Hardening found by replica-test on 2026-11-30 (BUG-012, BUG-014, BUG-016).

-- BUG-012: an attachment row may only point at a storage object under its own item:
--   <org_id>/<work_item_id>/<uuid>-<name>. Without this, anyone who could insert a row
--   (Supabase exposes inserts through its REST API) could point it at another object.
create or replace function attachments_path_guard() returns trigger language plpgsql as $$
declare v_org uuid;
begin
  select org_id into v_org from work_items where id = new.work_item_id;
  if new.storage_path !~ ('^' || v_org::text || '/' || new.work_item_id::text || '/[0-9a-f-]{36}-[^/]+$') then
    raise exception 'storage path doesn''t match the item' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger attachments_path_guard before insert or update of storage_path, work_item_id on attachments
  for each row execute function attachments_path_guard();

-- BUG-014: a space's lead has to be in the space's team.
create or replace function spaces_lead_in_team() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.lead_id is not null and not exists (select 1 from org_members where org_id = new.org_id and user_id = new.lead_id) then
    raise exception 'space lead must be in the team' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger spaces_lead_in_team before insert or update of lead_id on spaces
  for each row execute function spaces_lead_in_team();
-- someone leaving the team stops being lead of its spaces
create or replace function org_members_clear_lead() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from orgs where id = old.org_id) then  -- skip when the whole team is being deleted
    update spaces set lead_id = null where org_id = old.org_id and lead_id = old.user_id;
  end if;
  return null;
end $$;
create trigger org_members_clear_lead after delete on org_members for each row execute function org_members_clear_lead();

-- BUG-016: team owners and admins can remove filters shared with the team (owners of a filter still can too).
create policy saved_filters_admin_delete on saved_filters for delete
  using (shared and org_role(org_id) in ('owner', 'admin'));
