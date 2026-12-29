// Workflow, board settings and timeline rules, against the local database.
// Run after `npm run db:reset`: npx tsx --env-file=.env.local --conditions=react-server tests/db/workflow.test.mts
import assert from "node:assert/strict";
import * as data from "../../lib/data/pg.ts";
import { asService, asUser, sql } from "../../lib/data/db.ts";

let passed = 0;
async function t(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log("  ✓", name); }
  catch (e) { console.log("  ✗", name, "\n    ", (e as Error).message); process.exitCode = 1; }
}
const id = async (e: string) => (await asService((tx) => tx<{ id: string }[]>`select id from profiles where email = ${e}`))[0].id;
const priya = await id("priya@acme.test"), sam = await id("sam@acme.test"), lena = await id("lena@acme.test");
const org = (await data.listOrgs(priya))[0];
const made = await data.createSpace(priya, org.id, { key: "WFT", name: "Workflow test", kind: "kanban" });
assert.ok(made.ok);
const space = made.data.id;
const ctx = async () => { const c = await data.getSpaceContext(priya, "WFT"); assert.ok(typeof c !== "string"); return c; };
const status = async (n: string) => { const s = (await ctx()).statuses.find((x) => x.name === n); assert.ok(s, `status ${n}`); return s; };
const column = async (n: string) => { const c = (await ctx()).columns.find((x) => x.name === n); assert.ok(c, `column ${n}`); return c; };
const good = <D,>(r: { ok: true; data: D } | { ok: false; error: string }) => { assert.ok(r.ok, r.ok ? "" : r.error); return r.data; };
const bad = (r: { ok: boolean; error?: string }, re: RegExp) => { assert.equal(r.ok, false); assert.match(r.error!, re); };
const item = async (summary: string, statusName?: string) => good(await data.createWorkItem(priya, { spaceId: space, summary, ...(statusName ? { statusId: (await status(statusName)).id } : {}) }));

console.log("workflow");
await t("members and outsiders can't change statuses, columns or moves", async () => {
  const s = await status("To Do"), c = await column("To Do");
  for (const r of [await data.addStatus(lena, space, { name: "X", category: "todo" }), await data.updateStatus(lena, s.id, { name: "X" }), await data.deleteStatus(lena, s.id, null), await data.reorderStatuses(lena, space, []),
    await data.saveTransitions(lena, space, true, []), await data.addColumn(lena, space, "X"), await data.updateColumn(lena, c.id, { name: "X" }), await data.reorderColumns(lena, space, []), await data.deleteColumn(lena, c.id), await data.setStatusColumn(lena, s.id, null)]) bad(r, /Only project admins/);
});
await t("a new status sits with its group and shows on the board", async () => {
  assert.equal(good(await data.addStatus(priya, space, { name: "In Review", category: "in_progress" })).column, "In Progress");
  assert.deepEqual((await ctx()).statuses.map((s) => s.name), ["To Do", "In Progress", "In Review", "Done"]);
  bad(await data.addStatus(priya, space, { name: "in review", category: "todo" }), /already has/);
});
await t("changing a status's group updates what counts as resolved", async () => {
  const it = await item("Reviewed thing", "In Review");
  good(await data.updateStatus(priya, (await status("In Review")).id, { category: "done" }));
  const resolved = async () => (await asService((tx) => tx<{ r: string | null }[]>`select resolved_at as r from work_items where id = ${it.id}`))[0].r;
  assert.ok(await resolved());
  good(await data.updateStatus(priya, (await status("In Review")).id, { category: "in_progress" }));
  assert.equal(await resolved(), null);
});
await t("a project keeps a done status and a not-done one", async () => {
  bad(await data.deleteStatus(priya, (await status("Done")).id, null), /Done group/);
  bad(await data.updateStatus(priya, (await status("Done")).id, { category: "todo" }), /Done group/);
});
await t("restricted moves apply to edits and to board drags", async () => {
  const [todo, prog, review, done] = [await status("To Do"), await status("In Progress"), await status("In Review"), await status("Done")];
  bad(await data.saveTransitions(priya, space, true, [[todo.id, crypto.randomUUID()]]), /changed while/);
  good(await data.saveTransitions(priya, space, true, [[todo.id, review.id], [review.id, done.id]]));
  const it = await item("Fixed path");
  bad(await data.updateWorkItem(priya, it.id, { statusId: done.id }), /doesn’t allow/);
  bad(await data.moveCard(priya, it.id, (await column("Done")).id, null, null), /doesn’t allow/);
  // In Progress column holds In Progress and In Review; only In Review is reachable
  assert.equal(good(await data.moveCard(priya, it.id, (await column("In Progress")).id, null, null)).statusId, review.id);
  bad(await data.updateWorkItem(priya, it.id, { statusId: prog.id }), /doesn’t allow/);
});
await t("deleting a status moves its items, deleted ones too, even with restricted moves", async () => {
  const review = await status("In Review"), todo = await status("To Do");
  const live = await item("Live", "In Review"), bin = await item("Binned", "In Review");
  good(await data.deleteWorkItem(priya, bin.id));
  bad(await data.deleteStatus(priya, review.id, null), /Pick a status/);
  const web = await data.getSpaceContext(priya, "WEB"); assert.ok(typeof web !== "string");
  bad(await data.deleteStatus(priya, review.id, web.statuses[0].id), /from this project/);
  assert.ok(good(await data.deleteStatus(priya, review.id, todo.id)).moved >= 2);
  const rows = await asService((tx) => tx<{ statusId: string }[]>`select status_id from work_items where id in (${live.id}, ${bin.id})`);
  assert.ok(rows.length === 2 && rows.every((r) => r.statusId === todo.id));
  assert.equal((await ctx()).space.enforceTransitions, true);
  const [ev] = await asService((tx) => tx<{ actorId: string }[]>`select actor_id from item_events where work_item_id = ${live.id} and field = 'status' order by id desc limit 1`);
  assert.equal(ev.actorId, priya);
});
await t("a status added under restricted moves can be reached and left", async () => {
  good(await data.addStatus(priya, space, { name: "Blocked", category: "in_progress" }));
  const it = await item("Blockable");
  good(await data.updateWorkItem(priya, it.id, { statusId: (await status("Blocked")).id }));
  good(await data.updateWorkItem(priya, it.id, { statusId: (await status("Done")).id }));
  good(await data.saveTransitions(priya, space, false, []));
});

console.log("board settings");
await t("columns: add, reorder, limit, delete only when empty", async () => {
  good(await data.addColumn(priya, space, "Blocked"));
  const c = await ctx(), col = await column("Blocked");
  good(await data.reorderColumns(priya, space, [col.id, ...c.columns.filter((x) => x.id !== col.id).map((x) => x.id)]));
  assert.equal((await ctx()).columns[0].name, "Blocked");
  bad(await data.reorderColumns(priya, space, [col.id]), /changed while/);
  good(await data.updateColumn(priya, col.id, { wipMax: 2 }));
  assert.equal((await column("Blocked")).wipMax, 2);
  good(await data.setStatusColumn(priya, (await status("Blocked")).id, col.id));
  bad(await data.deleteColumn(priya, col.id), /Move its statuses/);
  good(await data.setStatusColumn(priya, (await status("Blocked")).id, null));
  good(await data.deleteColumn(priya, col.id));
});
await t("a status can't go in another project's column", async () => {
  const web = await data.getSpaceContext(priya, "WEB"); assert.ok(typeof web !== "string");
  bad(await data.setStatusColumn(priya, (await status("To Do")).id, web.columns[0].id), /from this board/);
});
await t("with Done as the first column, new items still start as not done and the backlog still lists open work", async () => {
  const c = await ctx(), done = await column("Done");
  good(await data.reorderColumns(priya, space, [done.id, ...c.columns.filter((x) => x.id !== done.id).map((x) => x.id)]));
  const it = await item("Starts open");
  assert.notEqual(it.status.category, "done");
  const b = await data.getBacklog(priya, "WFT"); assert.ok(typeof b !== "string");
  assert.ok(b.backlog.some((x) => x.id === it.id) && b.backlog.every((x) => x.status.category !== "done"));
});

console.log("ranks");
await t("creating still works after the top item is deleted, and restoring it doesn't clash", async () => {
  const top = await item("Top"); good(await data.deleteWorkItem(priya, top.id));
  const next = await item("New top");
  good(await data.deleteWorkItem(priya, top.id, true));
  const rows = await asService((tx) => tx<{ rank: string }[]>`select rank from work_items where id in (${top.id}, ${next.id})`);
  assert.equal(new Set(rows.map((r) => r.rank)).size, 2);
});

console.log("dates and timeline");
await t("start can't be after due, whichever one changes", async () => {
  const it = await item("Dated");
  good(await data.updateWorkItem(sam, it.id, { startDate: "2027-01-10", dueDate: "2027-01-20" }));
  bad(await data.updateWorkItem(sam, it.id, { dueDate: "2027-01-05" }), /on or before/);
  bad(await data.updateWorkItem(sam, it.id, { startDate: "2027-02-01" }), /on or before/);
  good(await data.updateWorkItem(sam, it.id, { startDate: null }));
});
await t("the timeline lists epics and only blocks-links between them", async () => {
  const v = await data.getTimeline(priya, "WEB"); assert.ok(typeof v !== "string");
  assert.equal(v.epics.length, 3); assert.equal(v.links.length, 0);
  good(await data.addLink(priya, v.epics[0].id, "blocks", v.epics[1].key));
  good(await data.addLink(priya, v.epics[0].id, "relates", v.epics[2].key));
  const after = await data.getTimeline(priya, "WEB"); assert.ok(typeof after !== "string");
  assert.equal(after.links.length, 1);
});
await t("raw SQL: a member can't write workflow tables", async () => {
  const s = await status("To Do");
  assert.equal((await asUser(lena, (tx) => tx`update statuses set name = 'Hacked' where id = ${s.id} returning 1`)).length, 0);
  assert.equal((await asUser(lena, (tx) => tx`delete from board_columns returning 1`)).length, 0);
});

console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
await sql().end();
