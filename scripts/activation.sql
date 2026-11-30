-- Activation, the launch plan's one number to watch: of the teams created in each week, how many
-- got work moving within 24 hours (a sprint started, or for Kanban an item moved to a new status).
-- Counts only: no names, emails or content. Run read-only against production:
--   psql "$DATABASE_URL" -f scripts/activation.sql
with teams as (
  select o.id, o.created_at from orgs o
  where o.created_at > now() - interval '12 weeks'
),
moved as (
  select t.id,
    exists (
      select 1 from sprints sp
      join boards b on b.id = sp.board_id
      join spaces s on s.id = b.space_id
      where s.org_id = t.id and sp.state <> 'future' and sp.start_at < t.created_at + interval '24 hours'
    ) or exists (
      select 1 from item_events e
      join work_items w on w.id = e.work_item_id
      join spaces s on s.id = w.space_id
      where s.org_id = t.id and e.field = 'status' and e.created_at < t.created_at + interval '24 hours'
    ) as activated
  from teams t
)
select date_trunc('week', t.created_at)::date as week,
       count(*) as new_teams,
       count(*) filter (where m.activated) as activated_24h,
       round(100.0 * count(*) filter (where m.activated) / count(*), 1) as pct
from teams t join moved m using (id)
group by 1 order by 1 desc;
