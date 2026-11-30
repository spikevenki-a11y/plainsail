// Row level security and data-layer checks against a real Postgres with the migrations applied.
// Run: DATABASE_URL=... npx tsx --conditions=react-server tests/db/isolation.test.mts
import assert from "node:assert/strict";
import * as data from "../../lib/data/pg.ts";
import { asUser, asService, sql } from "../../lib/data/db.ts";

let passed = 0;
async function t(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log("  ✓", name); }
  catch (e) { console.log("  ✗", name, "\n    ", (e as Error).message); process.exitCode = 1; }
}
const rejects = async (p: Promise<unknown>, re: RegExp) => { try { await p; } catch (e) { assert.match((e as Error).message, re); return; } assert.fail("expected an error"); };

const users = await asService((tx) => tx<{ id: string; email: string }[]>`select id, email from profiles`);
const id = (e: string) => users.find((u) => u.email === e)!.id;
const priya = id("priya@acme.test"), sam = id("sam@acme.test"), kenji = id("kenji@acme.test");

// a second, unrelated team
const out = await data.signUp("Olu Adeyemi", `olu${Date.now()}@other.test`);
assert.ok(out.ok); const olu = out.data.id;
const org2 = await data.createOrg(olu, "Other Co"); assert.ok(org2.ok);
const sp2 = await data.createSpace(olu, org2.data.id, { key: "OTH", name: "Other", kind: "scrum" }); assert.ok(sp2.ok);
const it2 = await data.createWorkItem(olu, { spaceId: sp2.data.id, summary: "Secret roadmap item" }); assert.ok(it2.ok);

console.log("isolation between teams");
await t("outsider sees none of Acme's spaces", async () => { assert.equal(await data.getSpaceContext(olu, "WEB"), "not_found"); });
await t("outsider can't open an Acme item by key", async () => { assert.equal(await data.getItemDetail(olu, "WEB-4"), "not_found"); });
await t("outsider's search returns only their own items", async () => {
  const r = await data.search(olu, "checkout"); assert.ok(r.ok); assert.equal(r.data.items.length, 0);
  const r2 = await data.search(olu, "roadmap"); assert.ok(r2.ok); assert.equal(r2.data.items.length, 1);
});
await t("raw SQL as the outsider returns zero Acme rows in every table", async () => {
  const counts = await asUser(olu, (tx) => tx<{ n: number }[]>`
    select (select count(*) from work_items w join spaces s on s.id = w.space_id where s.key in ('WEB','MOB','OPS'))::int
         + (select count(*) from orgs where slug = 'acme-studio')::int
         + (select count(*) from comments c join work_items w on w.id = c.work_item_id where w.org_id <> ${org2.data.id})::int
         + (select count(*) from notifications where user_id <> ${olu})::int
         + (select count(*) from profiles where email like '%@acme.test')::int
         + (select count(*) from item_events e join work_items w on w.id = e.work_item_id where w.org_id <> ${org2.data.id})::int as n`);
  assert.equal(counts[0].n, 0);
});
await t("Acme owner can't see the other team either", async () => {
  assert.equal(await data.getSpaceContext(priya, "OTH"), "not_found");
  const r = await data.search(priya, "roadmap"); assert.ok(r.ok); assert.equal(r.data.items.length, 0);
});
await t("outsider can't write into Acme by id", async () => {
  const web = await data.getSpaceContext(priya, "WEB"); assert.ok(typeof web !== "string");
  const c = await data.createWorkItem(olu, { spaceId: web.space.id, summary: "sneaky" }); assert.equal(c.ok, false);
  const d = await data.getItemDetail(priya, "WEB-4"); assert.ok(typeof d !== "string");
  const u = await data.updateWorkItem(olu, d.item.id, { summary: "hacked" }); assert.equal(u.ok, false);
  const cm = await data.addComment(olu, d.item.id, "hi"); assert.equal(cm.ok, false);
});

console.log("roles inside a team");
await t("guest viewer can read WEB but not write", async () => {
  const b = await data.getBacklog(kenji, "WEB"); assert.ok(typeof b !== "string"); assert.equal(b.ctx.role, "viewer");
  const it = b.sprints[0].items[0];
  const u = await data.updateWorkItem(kenji, it.id, { summary: "nope" }); assert.equal(u.ok, false);
});
await t("guest can't see MOB (not a member) → forbidden, not not_found", async () => { assert.equal(await data.getSpaceContext(kenji, "MOB"), "forbidden"); });
await t("member can't start or complete sprints", async () => {
  const b = await data.getBacklog(sam, "WEB"); assert.ok(typeof b !== "string");
  const active = b.sprints.find((s) => s.state === "active")!;
  const r = await data.completeSprint(sam, active.id, "backlog"); assert.equal(r.ok, false);
});

console.log("column grants and guards (direct SQL as a signed-in user)");
await t("org owner can't change their own plan or seat limit", async () => {
  await rejects(asUser(priya, (tx) => tx`update orgs set plan = 'business', seat_limit = 9999 where slug = 'acme-studio'`), /permission denied/);
});
await t("member can't flip a sprint's state directly", async () => {
  await rejects(asUser(sam, (tx) => tx`update sprints set state = 'closed', completed_at = now() where state = 'active'`), /permission denied/);
});
await t("even an admin can't flip state outside the RPC", async () => {
  await rejects(asUser(priya, (tx) => tx`update sprints set state = 'closed', completed_at = now() where state = 'active'`), /permission denied/);
});
await t("member can't rewrite item numbers or org", async () => {
  await rejects(asUser(sam, (tx) => tx`update work_items set number = 999 where number = 4`), /permission denied/);
});
await t("nobody can edit someone else's email on profiles", async () => {
  await rejects(asUser(sam, (tx) => tx`update profiles set email = 'x@y.z' where id = ${sam}`), /permission denied/);
});

console.log("behaviour");
await t("new items get the next key in their space", async () => {
  const web = await data.getSpaceContext(sam, "WEB"); assert.ok(typeof web !== "string");
  const a = await data.createWorkItem(sam, { spaceId: web.space.id, summary: "Key test A" });
  const b = await data.createWorkItem(sam, { spaceId: web.space.id, summary: "Key test B" });
  assert.ok(a.ok && b.ok); assert.equal(b.data.number, a.data.number + 1); assert.match(a.data.key, /^WEB-\d+$/);
});
await t("soft delete hides the item and restore brings it back", async () => {
  const web = await data.getSpaceContext(sam, "WEB"); assert.ok(typeof web !== "string");
  const a = await data.createWorkItem(sam, { spaceId: web.space.id, summary: "Delete me" }); assert.ok(a.ok);
  assert.ok((await data.deleteWorkItem(sam, a.data.id)).ok);
  assert.equal(await data.getItemDetail(sam, a.data.key), "not_found");
  assert.ok((await data.deleteWorkItem(sam, a.data.id, true)).ok);
  assert.notEqual(await data.getItemDetail(sam, a.data.key), "not_found");
});
await t("sub-tasks follow their parent into a sprint", async () => {
  const b = await data.getBacklog(sam, "WEB"); assert.ok(typeof b !== "string");
  const future = b.sprints.find((s) => s.state === "future")!;
  const story = await data.createWorkItem(sam, { spaceId: b.ctx.space.id, summary: "Parent story", typeId: b.ctx.types.find((x) => x.name === "Story")!.id });
  assert.ok(story.ok);
  const sub = await data.createWorkItem(sam, { spaceId: b.ctx.space.id, summary: "Child", typeId: b.ctx.types.find((x) => x.level === -1)!.id, parentId: story.data.id });
  assert.ok(sub.ok);
  assert.ok((await data.rankItems(sam, [story.data.id], null, null, future.id)).ok);
  const d = await data.getItemDetail(sam, sub.data.key); assert.ok(typeof d !== "string"); assert.equal(d.item.sprintId, future.id);
});
await t("orphan sub-task is rejected with a readable message", async () => {
  const web = await data.getSpaceContext(sam, "WEB"); assert.ok(typeof web !== "string");
  const r = await data.createWorkItem(sam, { spaceId: web.space.id, summary: "x", typeId: web.types.find((x) => x.level === -1)!.id });
  assert.equal(r.ok, false); assert.match(!r.ok ? r.error : "", /sub-task needs a parent/i);
});
await t("conflict check: stale updatedAt is refused", async () => {
  const d = await data.getItemDetail(sam, "WEB-8"); assert.ok(typeof d !== "string");
  assert.ok((await data.updateWorkItem(sam, d.item.id, { summary: "Cache shipping quotes for 10 minutes" }, d.item.updatedAt)).ok);
  const stale = await data.updateWorkItem(sam, d.item.id, { summary: "older edit" }, d.item.updatedAt);
  assert.equal(stale.ok, false);
});
await t("mention creates a notification for the other person only", async () => {
  const d = await data.getItemDetail(sam, "WEB-8"); assert.ok(typeof d !== "string");
  assert.ok((await data.addComment(sam, d.item.id, "Can you look, @Lena Fischer?")).ok);
  const lena = id("lena@acme.test");
  const n = await data.listNotifications(lena); assert.ok(n.some((x) => x.kind === "mention" && x.itemKey === "WEB-8"));
});
await t("sprint completion blocked by open sub-task, then completes and carries over", async () => {
  const b = await data.getBacklog(priya, "WEB"); assert.ok(typeof b !== "string");
  const active = b.sprints.find((s) => s.state === "active")!;
  const parent = active.items.find((i) => i.key === "WEB-4")!;
  const done = b.ctx.statuses.find((s) => s.category === "done")!;
  assert.ok((await data.updateWorkItem(priya, parent.id, { statusId: done.id })).ok);
  const blocked = await data.completeSprint(priya, active.id, "new");
  assert.equal(blocked.ok, false); assert.match(!blocked.ok ? blocked.error : "", /WEB-4/);
  const sub = await data.getItemDetail(priya, "WEB-6"); assert.ok(typeof sub !== "string");
  assert.ok((await data.updateWorkItem(priya, sub.item.id, { statusId: done.id })).ok);
  const r = await data.completeSprint(priya, active.id, "new"); assert.ok(r.ok, !r.ok ? r.error : "");
  assert.ok(r.data.carriedOver > 0);
  const b2 = await data.getBacklog(priya, "WEB"); assert.ok(typeof b2 !== "string");
  assert.ok(!b2.sprints.some((s) => s.state === "active"));
});
await t("rate limit trips after the limit", async () => {
  const hits = await asUser(sam, async (tx) => { const out: boolean[] = []; for (let i = 0; i < 4; i++) out.push((await tx<{ ok: boolean }[]>`select hit_rate_limit('test', 3, 60) as ok`)[0].ok); return out; });
  assert.deepEqual(hits, [true, true, true, false]);
});
await t("account deletion is blocked for a sole owner with teammates", async () => {
  const r = await data.prepareAccountDeletion(priya); assert.equal(r.ok, false);
});
await t("account deletion removes a solo team entirely", async () => {
  const r = await data.prepareAccountDeletion(olu); assert.ok(r.ok); assert.equal(r.data.deletedOrgs, 1);
  await data.deleteAuthUserLocally(olu);
  const left = await asService((tx) => tx`select 1 from profiles where id = ${olu} union all select 1 from orgs where id = ${org2.data.id} union all select 1 from work_items where org_id = ${org2.data.id}`);
  assert.equal(left.length, 0);
});

console.log("role management (0004)");
const ana = id("ana@acme.test"), lena = id("lena@acme.test");
const acme = (await asService((tx) => tx<{ id: string }[]>`select id from orgs where slug = 'acme-studio'`))[0].id;
await t("an admin can't demote or remove the owner, even with raw SQL", async () => {
  await asUser(ana, (tx) => tx`update org_members set role = 'member' where org_id = ${acme} and user_id = ${priya}`);
  await asUser(ana, (tx) => tx`delete from org_members where org_id = ${acme} and user_id = ${priya}`);
  const [r] = await asService((tx) => tx<{ role: string }[]>`select role from org_members where org_id = ${acme} and user_id = ${priya}`);
  assert.equal(r.role, "owner"); // RLS filtered both statements to zero rows
  const viaApi = await data.setOrgRole(ana, acme, priya, "member"); assert.equal(viaApi.ok, false);
});
await t("an admin can't make anyone an owner", async () => {
  await rejects(asUser(ana, (tx) => tx`update org_members set role = 'owner' where org_id = ${acme} and user_id = ${lena}`), /row-level security/);
  const r = await data.setOrgRole(ana, acme, lena, "owner"); assert.equal(r.ok, false);
});
await t("the last owner can't step down", async () => {
  const r = await data.setOrgRole(priya, acme, priya, "admin"); assert.equal(r.ok, false); assert.match(!r.ok ? r.error : "", /at least one owner/);
});
await t("owner transfers ownership, then can step down", async () => {
  assert.ok((await data.setOrgRole(priya, acme, ana, "owner")).ok);
  assert.ok((await data.setOrgRole(priya, acme, priya, "admin")).ok);
  assert.ok((await data.setOrgRole(ana, acme, priya, "owner")).ok); // and back
  assert.ok((await data.setOrgRole(priya, acme, ana, "admin")).ok);
});
await t("members can't change roles", async () => {
  const r = await data.setOrgRole(sam, acme, lena, "guest"); assert.equal(r.ok, false);
  const s2 = await data.getSpaceContext(sam, "WEB"); assert.ok(typeof s2 !== "string");
  const r2 = await data.setSpaceRole(sam, s2.space.id, lena, "viewer"); assert.equal(r2.ok, false);
});
await t("space admin makes a member a viewer; it takes effect", async () => {
  const s2 = await data.getSpaceContext(priya, "WEB"); assert.ok(typeof s2 !== "string");
  assert.ok((await data.setSpaceRole(priya, s2.space.id, lena, "viewer")).ok);
  const asLena = await data.getSpaceContext(lena, "WEB"); assert.ok(typeof asLena !== "string"); assert.equal(asLena.role, "viewer");
  const it = await data.createWorkItem(lena, { spaceId: s2.space.id, summary: "should fail" }); assert.equal(it.ok, false);
  assert.ok((await data.setSpaceRole(priya, s2.space.id, lena, null)).ok);
  const back = await data.getSpaceContext(lena, "WEB"); assert.ok(typeof back !== "string"); assert.equal(back.role, "member");
});
await t("team admins can't be downgraded per space", async () => {
  const s2 = await data.getSpaceContext(priya, "WEB"); assert.ok(typeof s2 !== "string");
  const r = await data.setSpaceRole(priya, s2.space.id, ana, "viewer"); assert.equal(r.ok, false);
});
await t("people from another team can't be added to a space", async () => {
  const s2 = await data.getSpaceContext(priya, "WEB"); assert.ok(typeof s2 !== "string");
  const stranger = await data.signUp("Strange Person", `strange${Date.now()}@else.test`); assert.ok(stranger.ok);
  const r = await data.setSpaceRole(priya, s2.space.id, stranger.data.id, "member"); assert.equal(r.ok, false);
});
await t("removing someone from the team removes their space roles", async () => {
  const s2 = await data.getSpaceContext(priya, "MOB"); assert.ok(typeof s2 !== "string");
  assert.ok((await data.setSpaceRole(priya, s2.space.id, kenji, "member")).ok);
  assert.ok((await data.removeOrgMember(priya, acme, kenji)).ok);
  const left = await asService((tx) => tx`select 1 from space_members where user_id = ${kenji}`);
  assert.equal(left.length, 0);
  assert.equal(await data.getSpaceContext(kenji, "WEB"), "not_found");
});
await t("private space: team members without a role lose access", async () => {
  const s2 = await data.getSpaceContext(priya, "OPS"); assert.ok(typeof s2 !== "string");
  assert.ok((await data.updateSpace(priya, s2.space.id, { access: "private" })).ok);
  assert.equal(await data.getSpaceContext(sam, "OPS"), "forbidden");
  assert.ok((await data.updateSpace(priya, s2.space.id, { access: "open" })).ok);
  assert.notEqual(await data.getSpaceContext(sam, "OPS"), "forbidden");
});

console.log("gap-round probes (replica-test 2026-11-30)");
{
  const storage = await import("../../lib/storage.ts");
  const { parseDoc } = await import("../../lib/rich-text.ts");
  const web = await data.getItemDetail(priya, "WEB-5"); assert.ok(typeof web !== "string");
  const x = await data.signUp("Xia Outsider", `xia${Date.now()}@other.test`); assert.ok(x.ok); const xia = x.data.id;
  const xo = await data.createOrg(xia, "Xia Co"); assert.ok(xo.ok);
  const xs = await data.createSpace(xia, xo.data.id, { key: "XIA", name: "Xia", kind: "kanban" }); assert.ok(xs.ok);
  const xi = await data.createWorkItem(xia, { spaceId: xs.data.id, summary: "Xia's private file holder" }); assert.ok(xi.ok);
  const theirItem = xi.data.id;
  await t("BUG-012 an attachment row can't point at another item's (or team's) storage path", async () => {
    const r = await data.requestAttachmentUpload(xia, theirItem, { filename: "secret.txt", size: 6, mime: "text/plain" }); assert.ok(r.ok);
    storage.writeLocal(r.data.key, Buffer.from("secret"));
    await rejects(asUser(sam, (tx) => tx`insert into attachments (work_item_id, uploader_id, filename, mime_type, size_bytes, storage_path) values (${web.item.id}, ${sam}, 'x.txt', 'text/plain', 6, ${r.data.key})`), /storage path/);
  });
  await t("BUG-013 confirm must match the type and size the upload was signed for", async () => {
    const r = await data.requestAttachmentUpload(priya, web.item.id, { filename: "t.txt", size: 3, mime: "text/plain" }); assert.ok(r.ok);
    storage.writeLocal(r.data.key, Buffer.from("<b>"));
    const c = await data.confirmAttachment(priya, web.item.id, { key: r.data.key, ticket: r.data.ticket, filename: "t.png", size: 3, mime: "image/png" });
    assert.equal(c.ok, false);
    const ok = await data.confirmAttachment(priya, web.item.id, { key: r.data.key, ticket: r.data.ticket, filename: "t.txt", size: 3, mime: "text/plain" });
    assert.ok(ok.ok, ok.ok ? "" : ok.error);
    if (ok.ok) await data.deleteAttachment(priya, ok.data.id);
  });
  await t("BUG-010/011 names with '..' and punctuation upload and keep their name", async () => {
    const name = "Résumé v1..2 — final #3 (draft).txt";
    const r = await data.requestAttachmentUpload(priya, web.item.id, { filename: name, size: 1, mime: "text/plain" }); assert.ok(r.ok);
    storage.writeLocal(r.data.key, Buffer.from("x"));
    const c = await data.confirmAttachment(priya, web.item.id, { key: r.data.key, ticket: r.data.ticket, filename: name, size: 1, mime: "text/plain" });
    assert.ok(c.ok, c.ok ? "" : c.error); if (c.ok) { assert.equal(c.data.filename, name); await data.deleteAttachment(priya, c.data.id); }
  });
  await t("BUG-014 the space lead must be in the team", async () => {
    const stranger = await data.signUp("Lead Stranger", `lead${Date.now()}@else.test`); assert.ok(stranger.ok);
    const r = await data.updateSpace(priya, web.ctx.space.id, { leadId: stranger.data.id }); assert.equal(r.ok, false);
  });
  await t("BUG-015 deeply nested descriptions are refused with a clear message", async () => {
    let deep: unknown = { type: "paragraph", content: [{ type: "text", text: "x" }] };
    for (let i = 0; i < 3000; i++) deep = { type: "blockquote", content: [deep] };
    const r = parseDoc({ type: "doc", content: [deep] }); assert.equal(r.ok, false); assert.match(r.ok ? "" : r.error, /nested/);
  });
  await t("BUG-016 team admins can remove a filter someone else shared; members can't", async () => {
    const f = await data.saveFilter(sam, { name: "Shared by Sam", query: "type:bug", shared: true }); assert.ok(f.ok);
    assert.equal((await data.deleteFilter(lena, f.data.id)).ok, false);
    const d = await data.deleteFilter(priya, f.data.id); assert.ok(d.ok, d.ok ? "" : d.error);
  });
}

console.log("space fields and type defaults (fixes.md #2, #4, #5)");
{
  const web = await data.getSpaceContext(priya, "WEB"); assert.ok(typeof web !== "string");
  await t("new spaces start simple: scrum has points only, kanban nothing optional", async () => {
    const o = (await data.listOrgs(priya))[0];
    const a = await data.createSpace(priya, o.id, { key: "SIMP", name: "Simple scrum", kind: "scrum" }); assert.ok(a.ok);
    const b = await data.createSpace(priya, o.id, { key: "SIMK", name: "Simple kanban", kind: "kanban" }); assert.ok(b.ok);
    assert.deepEqual(a.data.fields, { points: true, labels: false, dueDate: false });
    assert.deepEqual(b.data.fields, { points: false, labels: false, dueDate: false });
    assert.deepEqual(a.data.cardFields, ["epic", "priority", "points", "assignee"]);
  });
  await t("only space admins change fields; bad card fields are refused", async () => {
    assert.equal((await data.updateSpaceFields(sam, web.space.id, { fields: { labels: false } })).ok, false);
    assert.equal((await data.updateSpaceFields(priya, web.space.id, { cardFields: ["epic", "epic"] as never })).ok, false);
    assert.equal((await data.updateSpaceFields(priya, web.space.id, { cardFields: ["secret"] as never })).ok, false);
    await rejects(asUser(priya, (tx) => tx`update spaces set fields = '{"evil": 1}' where id = ${web.space.id}`), /spaces_fields_shape/);
    const ok = await data.updateSpaceFields(priya, web.space.id, { cardFields: ["assignee", "epic"] }); assert.ok(ok.ok);
    const again = await data.getSpaceContext(priya, "WEB"); assert.ok(typeof again !== "string");
    assert.deepEqual(again.space.cardFields, ["epic", "assignee"]); // stored in card order
    await data.updateSpaceFields(priya, web.space.id, { cardFields: ["epic", "labels", "priority", "points", "assignee"] });
  });
  await t("type defaults apply on create, and an explicit value wins", async () => {
    const bug = web.types.find((x) => x.name === "Bug")!;
    const d = await data.setTypeDefaults(priya, bug.id, { assignee: "creator", priority: 2, labels: ["triage"], points: 1, description: "Steps to reproduce:" });
    assert.ok(d.ok, d.ok ? "" : d.error);
    const c = await data.createWorkItem(sam, { spaceId: web.space.id, typeId: bug.id, summary: "Defaults check" }); assert.ok(c.ok);
    assert.equal(c.data.assigneeId, sam); assert.equal(c.data.priority, 2); assert.deepEqual(c.data.labels, ["triage"]); assert.equal(c.data.points, 1);
    const det = await data.getItemDetail(sam, c.data.key); assert.ok(typeof det !== "string"); assert.equal(det.item.description, "Steps to reproduce:");
    const c2 = await data.createWorkItem(sam, { spaceId: web.space.id, typeId: bug.id, summary: "Explicit", priority: 5, assigneeId: null }); assert.ok(c2.ok);
    assert.equal(c2.data.priority, 5); assert.equal(c2.data.assigneeId, null);
    await data.setTypeDefaults(priya, bug.id, {});
  });
  await t("type defaults: validation and who may set them", async () => {
    const task = web.types.find((x) => x.name === "Task")!;
    assert.equal((await data.setTypeDefaults(sam, task.id, { priority: 1 })).ok, false);
    assert.equal((await data.setTypeDefaults(priya, task.id, { labels: ["two words"] })).ok, false);
    assert.equal((await data.setTypeDefaults(priya, task.id, { priority: 9 as never })).ok, false);
    const stranger = await data.signUp("Def Stranger", `def${Date.now()}@else.test`); assert.ok(stranger.ok);
    assert.equal((await data.setTypeDefaults(priya, task.id, { assignee: stranger.data.id })).ok, false);
  });
  await t("a default assignee who can't work in the space any more is skipped", async () => {
    const task = web.types.find((x) => x.name === "Task")!;
    assert.ok((await data.setTypeDefaults(priya, task.id, { assignee: lena })).ok);
    assert.ok((await data.setSpaceRole(priya, web.space.id, lena, "viewer")).ok);
    const c = await data.createWorkItem(priya, { spaceId: web.space.id, typeId: task.id, summary: "Lena is a viewer now" }); assert.ok(c.ok);
    assert.equal(c.data.assigneeId, null);
    assert.ok((await data.setSpaceRole(priya, web.space.id, lena, null)).ok);
    await data.setTypeDefaults(priya, task.id, {});
  });
}

console.log("replica-test round 4 (2026-11-30)");
{
  const web = await data.getSpaceContext(priya, "WEB"); assert.ok(typeof web !== "string");
  const task = web.types.find((x) => x.name === "Task")!;
  await t("BUG-019 defaults stored in a bad shape don't break creating items", async () => {
    for (const junk of [{ priority: 99 }, { labels: "oops" }, { points: "lots" }, { assignee: "not-a-uuid" }, { description: 12345 }, { labels: ["a", 5] }]) {
      await asUser(priya, (tx) => tx`update work_types set defaults = ${tx.json(junk as never)} where id = ${task.id}`);
      const c = await data.createWorkItem(sam, { spaceId: web.space.id, typeId: task.id, summary: "after " + JSON.stringify(junk) });
      assert.ok(c.ok, `${JSON.stringify(junk)}: ${c.ok ? "" : c.error}`);
      assert.equal(c.data.priority, 3); assert.equal(c.data.points, null); assert.deepEqual(c.data.labels, []);
    }
    await asUser(priya, (tx) => tx`update work_types set defaults = '{}' where id = ${task.id}`);
  });
  await t("BUG-020 defaults don't fill fields the space has switched off", async () => {
    assert.ok((await data.setTypeDefaults(priya, task.id, { labels: ["hidden"], points: 3, priority: 2 })).ok);
    assert.ok((await data.updateSpaceFields(priya, web.space.id, { fields: { labels: false, points: false } })).ok);
    const c = await data.createWorkItem(sam, { spaceId: web.space.id, typeId: task.id, summary: "fields off" }); assert.ok(c.ok);
    assert.deepEqual(c.data.labels, []); assert.equal(c.data.points, null); assert.equal(c.data.priority, 2);
    await data.updateSpaceFields(priya, web.space.id, { fields: { labels: true, points: true } });
    await data.setTypeDefaults(priya, task.id, {});
  });
}

console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
await sql().end();
