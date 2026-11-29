// LOCAL ONLY: grow the demo Website space to about 20x its size for the speed budget (e2e/perf.spec.ts).
// Run after db:reset:  npm run db:seed-scale   (SCALE=20 by default; 25 seeded items x 20 = 500)
import postgres from "postgres";
import { generateNKeysBetween } from "fractional-indexing";

const url = process.env.DATABASE_URL!;
if (!/localhost|127\.0\.0\.1|host=\//.test(url)) { console.error("Refusing: seed-scale only runs against a local database."); process.exit(1); }
const sql = postgres(url, { max: 1, onnotice: () => {} });
const scale = Number(process.env.SCALE ?? 20);

const [space] = await sql`select id, org_id from spaces where key = 'WEB' order by created_at limit 1`;
const [{ n: existing }] = await sql`select count(*)::int as n from work_items where space_id = ${space.id}`;
const target = existing * scale, add = target - existing;
if (add <= 0) { console.log(`WEB already has ${existing} items`); process.exit(0); }

const types = await sql`select id, name from work_types where space_id = ${space.id} and level = 0`;
const statuses = await sql`select id from statuses where space_id = ${space.id} order by position`;
const people = await sql`select user_id from org_members where org_id = ${space.org_id} and role <> 'guest'`;
const epics = await sql`select w.id from work_items w join work_types t on t.id = w.type_id where w.space_id = ${space.id} and t.level = 1`;
const sprints = await sql`select s.id, s.state from sprints s join boards b on b.id = s.board_id where b.space_id = ${space.id} and s.state <> 'closed' order by s.state = 'active' desc, s.position`;
const [{ max }] = await sql`select max(rank) as max from work_items where space_id = ${space.id}`;
const ranks = generateNKeysBetween(max, null, add);

const verbs = ["Fix", "Speed up", "Add", "Remove", "Explain", "Test", "Redesign", "Log", "Cache", "Translate"];
const things = ["the checkout total", "password reset emails", "the order history page", "search suggestions", "the invoice PDF", "shipping estimates", "the mobile menu", "gift card balance", "the returns form", "cookie banner"];
const pick = <T,>(a: T[], i: number) => a[i % a.length];
const active = sprints.find((s) => s.state === "active"), future = sprints.find((s) => s.state === "future");

const rows = Array.from({ length: add }, (_, i) => ({
  org_id: space.org_id, space_id: space.id, number: 0,
  type_id: pick(types, i * 7).id, status_id: pick(statuses, i * 3).id,
  parent_id: i % 3 === 0 && epics.length ? pick(epics, i).id : null,
  // ~60 on the board, ~60 planned next, the rest in the backlog
  sprint_id: i < 60 && active ? active.id : i < 120 && future ? future.id : null,
  summary: `${pick(verbs, i)} ${pick(things, Math.floor(i / verbs.length))} (${i + 1})`,
  description_text: "", priority: (i % 5) + 1, assignee_id: i % 4 === 0 ? null : pick(people, i).user_id,
  reporter_id: pick(people, i + 1).user_id, points: i % 6 === 0 ? null : [1, 2, 3, 5, 8][i % 5],
  labels: i % 5 === 0 ? ["perf"] : [], rank: ranks[i],
}));
for (let i = 0; i < rows.length; i += 200) await sql`insert into work_items ${sql(rows.slice(i, i + 200))}`;
await sql`insert into sprint_items (sprint_id, work_item_id, points_at_start, added_at)
          select sprint_id, id, points, now() - interval '1 day' from work_items where space_id = ${space.id} and sprint_id is not null
          on conflict do nothing`;
// some conversation on the first hundred
const ids = await sql`select id, reporter_id from work_items where space_id = ${space.id} order by created_at desc limit 100`;
await sql`insert into comments ${sql(ids.flatMap((r) => [0, 1].map((k) => ({ work_item_id: r.id, author_id: r.reporter_id, body: sql.json({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: k ? "Looks good to me." : "Can we split this up?" }] }] }), body_text: k ? "Looks good to me." : "Can we split this up?" }))))}`;
console.log(`WEB: ${existing} → ${target} items, ${ids.length * 2} comments`);
await sql.end();
