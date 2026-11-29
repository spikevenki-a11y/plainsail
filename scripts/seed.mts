// Loads the demo team (invented people and work) into a database that has the migrations applied.
// Local:  DATABASE_URL=... npx tsx scripts/seed.ts
// Hosted: refuses unless SEED_ALLOW_REMOTE=1, because it writes auth.users directly; on a hosted
//         Supabase project create the five @acme.test users in the dashboard instead, or don't seed.
import postgres from "postgres";
import { seed } from "../lib/data/seed.ts";

const url = process.env.DATABASE_URL;
if (!url) { console.error("Set DATABASE_URL"); process.exit(1); }
if (!/localhost|127\.0\.0\.1|host=\//.test(url) && process.env.SEED_ALLOW_REMOTE !== "1") { console.error("Refusing to seed a remote database. Set SEED_ALLOW_REMOTE=1 if you're sure."); process.exit(1); }
const sql = postgres(url, { max: 1, onnotice: () => {} });
const s = seed();

await sql.begin(async (tx) => {
  if ((await tx`select 1 from orgs where slug = 'acme-studio'`).length) { console.log("demo team already seeded"); return; }
  // load a snapshot as-is: triggers would renumber items and reject the closed sprint's history
  await tx`set local session_replication_role = replica`;
  for (const u of s.users) {
    await tx`insert into auth.users (id, email, raw_user_meta_data) values (${u.id}, ${u.email}, ${tx.json({ full_name: u.displayName })})`;
    await tx`insert into profiles (id, display_name, email, time_zone) values (${u.id}, ${u.displayName}, ${u.email}, ${u.timeZone})`;
  }
  for (const o of s.orgs) await tx`insert into orgs (id, name, slug, plan, seat_limit, created_by) values (${o.id}, ${o.name}, ${o.slug}, ${o.plan}, ${o.seatLimit}, ${s.users[0].id})`;
  for (const m of s.orgMembers) await tx`insert into org_members (org_id, user_id, role) values (${m.orgId}, ${m.userId}, ${m.role})`;
  for (const i of s.invites) await tx`insert into invites (id, org_id, email, role, token_hash, created_at) values (${i.id}, ${i.orgId}, ${i.email}, ${i.role}, ${"seed-" + i.id}, ${i.createdAt})`;
  for (const sp of s.spaces) await tx`insert into spaces (id, org_id, key, name, kind, access, lead_id, next_number, enforce_transitions, created_at, fields, card_fields) values (${sp.id}, ${sp.orgId}, ${sp.key}, ${sp.name}, ${sp.kind}, ${sp.access}, ${sp.leadId}, ${sp.nextNumber}, false, ${sp.createdAt}, ${tx.json({ points: true, labels: true, dueDate: true })}, ${['epic', 'labels', 'priority', 'points', 'assignee']}::text[])`;
  for (const m of s.spaceMembers) await tx`insert into space_members (space_id, user_id, role) values (${m.spaceId}, ${m.userId}, ${m.role})`;
  // leads are space admins, like create_space() does
  for (const sp of s.spaces) if (sp.leadId) await tx`insert into space_members (space_id, user_id, role) values (${sp.id}, ${sp.leadId}, 'admin') on conflict do nothing`;
  for (const t of s.workTypes) await tx`insert into work_types (id, space_id, name, level, icon, position) values (${t.id}, ${t.spaceId}, ${t.name}, ${t.level}, ${t.icon}, ${t.position})`;
  for (const t of s.statuses) await tx`insert into statuses (id, space_id, name, category, position) values (${t.id}, ${t.spaceId}, ${t.name}, ${t.category}, ${t.position})`;
  for (const b of s.boards) await tx`insert into boards (id, space_id, name, next_sprint_no) values (${b.id}, ${b.spaceId}, ${b.name}, ${b.nextSprintNo})`;
  for (const c of s.columns) {
    await tx`insert into board_columns (id, board_id, name, position, wip_max) values (${c.id}, ${c.boardId}, ${c.name}, ${c.position}, ${c.wipMax})`;
    for (const st of c.statusIds) await tx`insert into column_statuses (board_id, column_id, status_id) values (${c.boardId}, ${c.id}, ${st})`;
  }
  for (const sp of s.sprints) await tx`insert into sprints (id, board_id, name, goal, state, start_at, end_at, completed_at, position) values (${sp.id}, ${sp.boardId}, ${sp.name}, ${sp.goal}, ${sp.state}, ${sp.startAt}, ${sp.endAt}, ${sp.completedAt}, ${sp.position})`;
  for (const i of s.items) await tx`
    insert into work_items (id, org_id, space_id, number, type_id, status_id, parent_id, sprint_id, summary, description_text, priority, assignee_id, reporter_id, points, due_date, labels, rank, flagged, resolved_at, created_at, updated_at)
    values (${i.id}, ${i.orgId}, ${i.spaceId}, ${i.number}, ${i.typeId}, ${i.statusId}, ${i.parentId}, ${i.sprintId}, ${i.summary}, ${i.description}, ${i.priority}, ${i.assigneeId}, ${i.reporterId}, ${i.points}, ${i.dueDate}, ${i.labels}::text[], ${i.rank}, ${i.flagged}, ${i.resolvedAt}, ${i.createdAt}, ${i.updatedAt})`;
  for (const x of s.sprintItems) {
    // planned items joined when the sprint started, so reports draw the right scope from day one
    const sp = s.sprints.find((y) => y.id === x.sprintId)!;
    const addedAt = sp.startAt ? new Date(Date.parse(sp.startAt) - 3600e3).toISOString() : new Date().toISOString();
    await tx`insert into sprint_items (sprint_id, work_item_id, added_at, added_after_start, points_at_start, outcome) values (${x.sprintId}, ${x.workItemId}, ${addedAt}, ${x.addedAfterStart}, ${x.pointsAtStart}, ${x.outcome})`;
  }
  const statusName = new Map(s.statuses.map((x) => [x.name + x.spaceId, x.id]));
  for (const e of s.events) {
    const it = s.items.find((i) => i.id === e.workItemId)!;
    const toId = e.field === "status" ? statusName.get(e.to + it.spaceId) ?? e.to : e.to;
    const fromId = e.field === "status" ? statusName.get(e.from + it.spaceId) ?? e.from : e.from;
    await tx`insert into item_events (work_item_id, actor_id, field, from_value, to_value, created_at) values (${e.workItemId}, ${e.actorId}, ${e.field}, ${fromId}, ${toId}, ${e.createdAt})`;
  }
  for (const w of s.watchers) await tx`insert into watchers (work_item_id, user_id) values (${w.workItemId}, ${w.userId}) on conflict do nothing`;
  for (const c of s.comments) await tx`insert into comments (id, work_item_id, author_id, body, body_text, created_at) values (${c.id}, ${c.workItemId}, ${c.authorId}, ${tx.json({ type: "text", text: c.body })}, ${c.body}, ${c.createdAt})`;
  for (const n of s.notifications) await tx`insert into notifications (id, user_id, org_id, work_item_id, actor_id, kind, payload, read_at, created_at, emailed_at) values (${n.id}, ${n.userId}, ${n.orgId}, ${n.workItemId}, ${n.actorId}, ${n.kind}, ${tx.json({ text: n.text })}, ${n.readAt}, ${n.createdAt}, ${n.createdAt})`;
  console.log(`seeded: ${s.users.length} people, ${s.spaces.length} spaces, ${s.items.length} items`);
});
await sql.end();
