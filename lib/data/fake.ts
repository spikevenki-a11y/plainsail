import "server-only";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { generateNKeysBetween } from "fractional-indexing";
import type * as T from "./types";
import { seed } from "./seed";

/*
 * Fake data layer: a JSON file + in-memory copy. It enforces the same rules as schema.sql
 * (per-space keys, hierarchy, same-space references, sprint lifecycle, roles) so screens
 * behave the same when the Supabase layer replaces it. Same function names and shapes.
 */

export type Store = {
  users: T.User[]; orgs: T.Org[]; orgMembers: T.OrgMember[]; invites: T.Invite[];
  spaces: T.Space[]; spaceMembers: T.SpaceMember[]; workTypes: T.WorkType[]; statuses: T.Status[];
  boards: T.Board[]; columns: T.BoardColumn[]; sprints: T.Sprint[]; items: T.WorkItem[];
  sprintItems: T.SprintItem[]; comments: T.Comment[]; events: T.ItemEvent[];
  watchers: { workItemId: string; userId: string }[]; notifications: T.Notification[];
  nextEventId: number;
};

const FILE = path.join(process.cwd(), ".data", "store.json");
// In production, server actions and page rendering can run in separate module instances, so an
// in-memory copy alone goes stale. Keep a cached copy but reload whenever the file has changed.
const g = globalThis as unknown as { __store?: Store; __storeMtime?: number };

function db(): Store {
  let mtime: number | undefined;
  try { mtime = fs.statSync(FILE).mtimeMs; } catch { mtime = undefined; }
  if (g.__store && mtime !== undefined && mtime === g.__storeMtime) return g.__store;
  if (mtime !== undefined) {
    try { g.__store = JSON.parse(fs.readFileSync(FILE, "utf8")) as Store; g.__storeMtime = mtime; return g.__store; } catch { /* corrupt: reseed below */ }
  }
  g.__store = seed();
  save();
  return g.__store;
}
function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(g.__store));
  fs.renameSync(tmp, FILE); // atomic swap so a reader never sees half a file
  g.__storeMtime = fs.statSync(FILE).mtimeMs;
}
export function resetStore() { g.__store = seed(); save(); }

const now = () => new Date().toISOString();
const ok = <D>(data: D): T.Result<D> => ({ ok: true, data });
const fail = (error: string): T.Result<never> => ({ ok: false, error });

// ---------------------------------------------------------------- access (mirrors space_role())
function orgRole(uid: string, orgId: string) {
  return db().orgMembers.find((m) => m.orgId === orgId && m.userId === uid)?.role ?? null;
}
function spaceRole(uid: string, space: T.Space): T.SpaceRole | null {
  const or = orgRole(uid, space.orgId);
  if (!or) return null;
  if (or === "owner" || or === "admin") return "admin";
  const sm = db().spaceMembers.find((m) => m.spaceId === space.id && m.userId === uid);
  if (sm) return sm.role;
  if (space.access === "open" && or === "member") return "member";
  return null;
}
const canWrite = (r: T.SpaceRole | null) => r === "admin" || r === "member";

// ---------------------------------------------------------------- joins
const userById = (id: string | null) => (id ? db().users.find((u) => u.id === id) ?? null : null);
const typeOf = (i: T.WorkItem) => db().workTypes.find((t) => t.id === i.typeId)!;
const statusOf = (i: T.WorkItem) => db().statuses.find((s) => s.id === i.statusId)!;
const liveItems = () => db().items.filter((i) => !i.deletedAt);
const byRank = (a: T.WorkItem, b: T.WorkItem) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0);

function view(i: T.WorkItem): T.ItemView {
  const s = db();
  const parent = i.parentId ? s.items.find((p) => p.id === i.parentId) ?? null : null;
  let epic: T.WorkItem | null = null;
  if (parent && typeOf(parent).level === 1) epic = parent;
  else if (parent?.parentId) {
    const gp = s.items.find((p) => p.id === parent.parentId);
    if (gp && typeOf(gp).level === 1) epic = gp;
  }
  const kids = liveItems().filter((c) => c.parentId === i.id);
  const pick = (w: T.WorkItem | null) => (w ? { id: w.id, key: w.key, summary: w.summary } : null);
  return {
    ...i, type: typeOf(i), status: statusOf(i), assignee: userById(i.assigneeId), reporter: userById(i.reporterId),
    parent: pick(parent), epic: pick(epic), childCount: kids.length, childDone: kids.filter((c) => statusOf(c).category === "done").length,
  };
}

function ctxFor(uid: string, space: T.Space): T.SpaceContext | null {
  const role = spaceRole(uid, space);
  if (!role) return null;
  const s = db();
  const board = s.boards.find((b) => b.spaceId === space.id)!;
  const people = s.orgMembers.filter((m) => m.orgId === space.orgId && (m.role !== "guest" || s.spaceMembers.some((sm) => sm.spaceId === space.id && sm.userId === m.userId)))
    .map((m) => userById(m.userId)!).sort((a, b) => a.displayName.localeCompare(b.displayName));
  return {
    space, org: s.orgs.find((o) => o.id === space.orgId)!, role,
    types: s.workTypes.filter((t) => t.spaceId === space.id).sort((a, b) => a.position - b.position),
    statuses: s.statuses.filter((t) => t.spaceId === space.id).sort((a, b) => a.position - b.position),
    board, columns: s.columns.filter((c) => c.boardId === board.id).sort((a, b) => a.position - b.position), people,
  };
}
function spaceByKey(uid: string, key: string) {
  const s = db();
  const orgIds = s.orgMembers.filter((m) => m.userId === uid).map((m) => m.orgId);
  return s.spaces.find((sp) => sp.key === key.toUpperCase() && orgIds.includes(sp.orgId)) ?? null;
}

// ---------------------------------------------------------------- reads
export async function getUser(uid: string) { return userById(uid); }
export async function getUserByEmail(email: string) { return db().users.find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? null; }
export async function listDemoUsers() {
  const s = db();
  return s.users.slice(0, 6).map((u) => ({ ...u, role: s.orgMembers.find((m) => m.userId === u.id)?.role ?? null }));
}
export async function listOrgs(uid: string) {
  const s = db();
  return s.orgMembers.filter((m) => m.userId === uid).map((m) => ({ ...s.orgs.find((o) => o.id === m.orgId)!, role: m.role }));
}
export async function listSpaces(uid: string, orgId: string) {
  const s = db();
  return s.spaces.filter((sp) => sp.orgId === orgId && spaceRole(uid, sp)).map((sp) => ({
    ...sp, lead: userById(sp.leadId), role: spaceRole(uid, sp)!, itemCount: liveItems().filter((i) => i.spaceId === sp.id).length,
  })).sort((a, b) => a.name.localeCompare(b.name));
}
export async function getSpaceContext(uid: string, key: string): Promise<T.SpaceContext | "not_found" | "forbidden"> {
  const sp = spaceByKey(uid, key);
  if (!sp) return "not_found";
  return ctxFor(uid, sp) ?? "forbidden";
}

export async function getBacklog(uid: string, key: string): Promise<T.BacklogView | "not_found" | "forbidden"> {
  const ctx = await getSpaceContext(uid, key);
  if (typeof ctx === "string") return ctx;
  const s = db();
  const items = liveItems().filter((i) => i.spaceId === ctx.space.id).sort(byRank);
  const lastColStatuses = new Set(ctx.columns.at(-1)?.statusIds ?? []);
  const top = items.filter((i) => typeOf(i).level === 0);
  const sprints = s.sprints.filter((sp) => sp.boardId === ctx.board.id && sp.state !== "closed")
    .sort((a, b) => (a.state === b.state ? a.position - b.position : a.state === "active" ? -1 : 1))
    .map((sp) => ({ ...sp, items: top.filter((i) => i.sprintId === sp.id).map(view) }));
  // backlog = not in an open sprint, not done (status not in the last column), not a sub-task
  const backlog = top.filter((i) => !i.sprintId && !lastColStatuses.has(i.statusId)).map(view);
  const epics = items.filter((i) => typeOf(i).level === 1).map(view);
  return { ctx, sprints, backlog, epics };
}

export async function getBoard(uid: string, key: string): Promise<T.BoardView | "not_found" | "forbidden"> {
  const ctx = await getSpaceContext(uid, key);
  if (typeof ctx === "string") return ctx;
  const s = db();
  const sprint = ctx.space.kind === "scrum" ? s.sprints.find((sp) => sp.boardId === ctx.board.id && sp.state === "active") ?? null : null;
  const cutoff = Date.now() - 14 * 864e5;
  const items = liveItems().filter((i) => i.spaceId === ctx.space.id && typeOf(i).level <= 0)
    .filter((i) => (ctx.space.kind === "scrum" ? sprint && i.sprintId === sprint.id : !(i.resolvedAt && Date.parse(i.resolvedAt) < cutoff)))
    .sort(byRank).map(view);
  const nextSprints = s.sprints.filter((sp) => sp.boardId === ctx.board.id && sp.state === "future").sort((a, b) => a.position - b.position);
  return { ctx, sprint, items, nextSprints };
}

export async function listItems(uid: string, key: string) {
  const ctx = await getSpaceContext(uid, key);
  if (typeof ctx === "string") return ctx;
  return { ctx, items: liveItems().filter((i) => i.spaceId === ctx.space.id).sort((a, b) => b.number - a.number).map(view) };
}

export async function getItemDetail(uid: string, itemKey: string): Promise<T.ItemDetail | "not_found" | "forbidden"> {
  const [k] = itemKey.toUpperCase().split("-");
  const sp = spaceByKey(uid, k);
  if (!sp) return "not_found";
  const ctx = ctxFor(uid, sp);
  if (!ctx) return "forbidden";
  const s = db();
  const it = liveItems().find((i) => i.spaceId === sp.id && i.key === itemKey.toUpperCase());
  if (!it) return "not_found";
  return {
    item: view(it), ctx,
    children: liveItems().filter((c) => c.parentId === it.id).sort(byRank).map(view),
    comments: s.comments.filter((c) => c.workItemId === it.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((c) => ({ ...c, author: userById(c.authorId) })),
    history: s.events.filter((e) => e.workItemId === it.id).sort((a, b) => b.id - a.id).map((e) => ({ ...e, actor: userById(e.actorId) })),
    sprints: s.sprints.filter((x) => x.boardId === ctx.board.id && (x.state !== "closed" || x.id === it.sprintId)),
    epics: liveItems().filter((e) => e.spaceId === sp.id && typeOf(e).level === 1).map(view),
    watching: s.watchers.some((w) => w.workItemId === it.id && w.userId === uid),
  };
}

export async function getSprintSummary(uid: string, sprintId: string): Promise<T.Result<T.SprintSummary>> {
  const s = db();
  const sprint = s.sprints.find((x) => x.id === sprintId);
  if (!sprint) return fail("Sprint not found.");
  const board = s.boards.find((b) => b.id === sprint.boardId)!;
  const space = s.spaces.find((x) => x.id === board.spaceId)!;
  if (!spaceRole(uid, space)) return fail("You don't have access to this space.");
  const items = liveItems().filter((i) => i.sprintId === sprintId && typeOf(i).level === 0);
  const done = items.filter((i) => statusOf(i).category === "done");
  const blockers = done.filter((p) => liveItems().some((c) => c.parentId === p.id && statusOf(c).category !== "done")).map((p) => p.key);
  return ok({ sprint, done: done.length, open: items.length - done.length, blockers });
}

export async function forYou(uid: string) {
  const orgs = await listOrgs(uid);
  if (!orgs.length) return null;
  const org = orgs[0];
  const spaces = await listSpaces(uid, org.id);
  const ids = new Set(spaces.map((x) => x.id));
  const mine = liveItems().filter((i) => ids.has(i.spaceId));
  return {
    org, spaces,
    assigned: mine.filter((i) => i.assigneeId === uid && statusOf(i).category !== "done").sort((a, b) => a.priority - b.priority || b.updatedAt.localeCompare(a.updatedAt)).map(view),
    recent: mine.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 12).map(view),
  };
}

/** Tiny query language (ours, not JQL): free text plus `field:value` pairs.
 *  fields: status, assignee (me|none|name), type, space, label, priority, sprint (active|none). Quotes allowed. */
export async function search(uid: string, q: string): Promise<T.Result<{ items: T.ItemView[]; terms: string[] }>> {
  const orgs = await listOrgs(uid);
  if (!orgs.length) return ok({ items: [], terms: [] });
  const spaces = (await listSpaces(uid, orgs[0].id)).map((x) => x.id);
  const tokens = q.match(/(\w+:"[^"]*"|\w+:\S+|"[^"]*"|\S+)/g) ?? [];
  const known = ["status", "assignee", "type", "space", "label", "priority", "sprint"];
  const filters: [string, string][] = []; const text: string[] = [];
  for (const t of tokens) {
    const m = t.match(/^(\w+):(.*)$/);
    if (m) {
      if (!known.includes(m[1].toLowerCase())) return fail(`Unknown field “${m[1]}”. Try: ${known.join(", ")}.`);
      filters.push([m[1].toLowerCase(), m[2].replace(/^"|"$/g, "").toLowerCase()]);
    } else text.push(t.replace(/^"|"$/g, "").toLowerCase());
  }
  const s = db();
  let items = liveItems().filter((i) => spaces.includes(i.spaceId));
  for (const [f, v] of filters) {
    items = items.filter((i) => {
      switch (f) {
        case "status": return statusOf(i).name.toLowerCase() === v || statusOf(i).category === v.replace(/\s+/g, "_");
        case "assignee": return v === "me" ? i.assigneeId === uid : v === "none" ? !i.assigneeId : (userById(i.assigneeId)?.displayName.toLowerCase().includes(v) ?? false);
        case "type": return typeOf(i).name.toLowerCase().startsWith(v);
        case "space": return s.spaces.find((x) => x.id === i.spaceId)!.key.toLowerCase() === v;
        case "label": return i.labels.some((l) => l.toLowerCase() === v);
        case "priority": return ["highest", "high", "medium", "low", "lowest"][i.priority - 1] === v || String(i.priority) === v;
        case "sprint": return v === "none" ? !i.sprintId : v === "active" ? s.sprints.some((x) => x.id === i.sprintId && x.state === "active") : false;
      }
      return true;
    });
  }
  if (text.length) items = items.filter((i) => text.every((w) => `${i.key} ${i.summary} ${i.description}`.toLowerCase().includes(w)));
  return ok({ items: items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 200).map(view), terms: text });
}

export async function listNotifications(uid: string) {
  const s = db();
  return s.notifications.filter((n) => n.userId === uid).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30)
    .map((n) => ({ ...n, actor: userById(n.actorId), itemKey: s.items.find((i) => i.id === n.workItemId)?.key ?? null }));
}
export async function listPeople(uid: string, orgId: string) {
  if (!orgRole(uid, orgId)) return null;
  const s = db();
  return {
    members: s.orgMembers.filter((m) => m.orgId === orgId).map((m) => ({ ...m, user: userById(m.userId)! })),
    invites: s.invites.filter((i) => i.orgId === orgId && !i.acceptedAt),
    myRole: orgRole(uid, orgId)!,
  };
}

// ---------------------------------------------------------------- auth + tenancy writes
export async function signUp(displayName: string, email: string): Promise<T.Result<T.User>> {
  if (await getUserByEmail(email)) return fail("An account with that email already exists. Sign in instead.");
  const u: T.User = { id: randomUUID(), displayName, email, timeZone: "UTC" };
  const s = db(); s.users.push(u);
  // pending invites become memberships on sign-up
  for (const inv of s.invites.filter((i) => i.email.toLowerCase() === email.toLowerCase() && !i.acceptedAt)) {
    inv.acceptedAt = now(); s.orgMembers.push({ orgId: inv.orgId, userId: u.id, role: inv.role });
  }
  save(); return ok(u);
}

export async function createOrg(uid: string, name: string): Promise<T.Result<T.Org>> {
  const s = db();
  let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 36) || "team";
  while (slug.length < 3) slug += "x";
  let n = 1; const base = slug;
  while (s.orgs.some((o) => o.slug === slug)) slug = `${base}-${++n}`;
  const org: T.Org = { id: randomUUID(), name, slug, plan: "free", seatLimit: 10 };
  s.orgs.push(org); s.orgMembers.push({ orgId: org.id, userId: uid, role: "owner" });
  save(); return ok(org);
}

export { suggestKey } from "../keys";
export async function keyAvailable(uid: string, orgId: string, key: string): Promise<T.Result<{ available: boolean; suggestion?: string }>> {
  const k = key.toUpperCase();
  if (!/^[A-Z][A-Z0-9]{1,9}$/.test(k)) return fail("Use 2–10 letters or digits, starting with a letter.");
  const taken = (x: string) => db().spaces.some((sp) => sp.orgId === orgId && sp.key === x);
  if (!taken(k)) return ok({ available: true });
  let i = 2; while (taken(`${k.slice(0, 9)}${i}`)) i++;
  return ok({ available: false, suggestion: `${k.slice(0, 9)}${i}` });
}

export async function createSpace(uid: string, orgId: string, input: { key: string; name: string; kind: "scrum" | "kanban" }): Promise<T.Result<T.Space>> {
  const r = orgRole(uid, orgId);
  if (!r || r === "guest") return fail("Only members can create spaces.");
  const avail = await keyAvailable(uid, orgId, input.key);
  if (!avail.ok) return avail;
  if (!avail.data.available) return fail(`The key ${input.key.toUpperCase()} is already used. Try ${avail.data.suggestion}.`);
  const s = db(); const t = now(); const key = input.key.toUpperCase();
  const space: T.Space = { id: randomUUID(), orgId, key, name: input.name, kind: input.kind, access: "open", leadId: uid, nextNumber: 1, enforceTransitions: false, createdAt: t, updatedAt: t };
  s.spaces.push(space); s.spaceMembers.push({ spaceId: space.id, userId: uid, role: "admin" });
  ([["Epic", 1, "epic"], ["Story", 0, "story"], ["Task", 0, "task"], ["Bug", 0, "bug"], ["Sub-task", -1, "subtask"]] as const)
    .forEach(([name, level, icon], position) => s.workTypes.push({ id: randomUUID(), spaceId: space.id, name, level, icon, position }));
  const sts = ([["To Do", "todo"], ["In Progress", "in_progress"], ["Done", "done"]] as const)
    .map(([name, category], position) => { const st: T.Status = { id: randomUUID(), spaceId: space.id, name, category, position }; s.statuses.push(st); return st; });
  const board: T.Board = { id: randomUUID(), spaceId: space.id, name: `${key} board`, nextSprintNo: input.kind === "scrum" ? 2 : 1 };
  s.boards.push(board);
  sts.forEach((st, position) => s.columns.push({ id: randomUUID(), boardId: board.id, name: st.name, position, wipMax: null, statusIds: [st.id] }));
  if (input.kind === "scrum") s.sprints.push({ id: randomUUID(), boardId: board.id, name: `${key} Sprint 1`, goal: null, state: "future", startAt: null, endAt: null, completedAt: null, position: 0 });
  save(); return ok(space);
}

export async function inviteMembers(uid: string, orgId: string, emails: string[]): Promise<T.Result<{ invited: number; skipped: string[] }>> {
  const r = orgRole(uid, orgId);
  if (r !== "owner" && r !== "admin") return fail("Only admins can invite people.");
  const s = db(); const org = s.orgs.find((o) => o.id === orgId)!;
  const seats = s.orgMembers.filter((m) => m.orgId === orgId).length + s.invites.filter((i) => i.orgId === orgId && !i.acceptedAt).length;
  const skipped: string[] = []; let invited = 0;
  for (const raw of emails) {
    const email = raw.trim().toLowerCase();
    if (!email) continue;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { skipped.push(`${email} (not an email)`); continue; }
    const existing = s.users.find((u) => u.email.toLowerCase() === email);
    if (existing && orgRole(existing.id, orgId)) { skipped.push(`${email} (already a member)`); continue; }
    if (s.invites.some((i) => i.orgId === orgId && i.email === email && !i.acceptedAt)) { skipped.push(`${email} (already invited)`); continue; }
    if (seats + invited >= org.seatLimit) { skipped.push(`${email} (seat limit of ${org.seatLimit} reached)`); continue; }
    if (existing) s.orgMembers.push({ orgId, userId: existing.id, role: "member" });
    else s.invites.push({ id: randomUUID(), orgId, email, role: "member", createdAt: now(), acceptedAt: null });
    invited++;
  }
  save(); return ok({ invited, skipped });
}

// ---------------------------------------------------------------- work item writes
function logEvent(itemId: string, actorId: string | null, field: string, from: unknown, to: unknown) {
  const s = db();
  s.events.push({ id: s.nextEventId++, workItemId: itemId, actorId, field, from: from == null ? null : String(from), to: to == null ? null : String(to), createdAt: now() });
}
function notify(n: Omit<T.Notification, "id" | "createdAt" | "readAt">) {
  if (n.userId === n.actorId) return;
  db().notifications.push({ ...n, id: randomUUID(), createdAt: now(), readAt: null });
}
function watch(itemId: string, userId: string | null) {
  const s = db();
  if (userId && !s.watchers.some((w) => w.workItemId === itemId && w.userId === userId)) s.watchers.push({ workItemId: itemId, userId });
}
function uniqueRank(spaceId: string, prev: string | null, next: string | null, n = 1) {
  const ranks = new Set(db().items.filter((i) => i.spaceId === spaceId).map((i) => i.rank));
  for (let tries = 0; tries < 8; tries++) {
    const keys = generateNKeysBetween(prev, next, n);
    const clash = keys.find((k) => ranks.has(k));
    if (!clash) return keys;
    prev = clash; // step past the item already holding that rank
  }
  throw new Error("Couldn't find a free position. Try again.");
}

/** Validates the same things as the work_items_validate trigger. */
function validate(it: T.WorkItem): string | null {
  const s = db();
  const type = s.workTypes.find((t) => t.id === it.typeId && t.spaceId === it.spaceId);
  if (!type) return "That work type doesn't belong to this space.";
  if (!s.statuses.some((x) => x.id === it.statusId && x.spaceId === it.spaceId)) return "That status doesn't belong to this space.";
  if (it.parentId) {
    const p = s.items.find((x) => x.id === it.parentId);
    if (!p) return "Parent not found.";
    if (p.id === it.id) return "An item can't be its own parent.";
    if (typeOf(p).level !== type.level + 1) return type.level === 0 ? "Only an epic can be the parent of this item." : type.level === -1 ? "A sub-task's parent must be a story, task or bug." : "Epics can't have a parent.";
    if (type.level === -1 && p.spaceId !== it.spaceId) return "A sub-task must be in the same space as its parent.";
  } else if (type.level === -1) return "A sub-task needs a parent.";
  if (it.startDate && it.dueDate && it.dueDate < it.startDate) return "The due date can't be before the start date.";
  if (it.summary.trim().length < 1 || it.summary.length > 255) return "Summary must be 1–255 characters.";
  if (it.points != null && (it.points < 0 || it.points > 100)) return "Points must be between 0 and 100.";
  return null;
}

export type CreateInput = {
  spaceId: string; typeId?: string; summary: string; description?: string; statusId?: string; parentId?: string | null;
  sprintId?: string | null; assigneeId?: string | null; priority?: T.Priority; points?: number | null; labels?: string[];
  dueDate?: string | null; afterId?: string | null; position?: "top" | "bottom";
};
export async function createWorkItem(uid: string, input: CreateInput): Promise<T.Result<T.ItemView>> {
  const s = db();
  const space = s.spaces.find((x) => x.id === input.spaceId);
  if (!space) return fail("Space not found.");
  if (!canWrite(spaceRole(uid, space))) return fail("You can view this space but not add to it.");
  const types = s.workTypes.filter((t) => t.spaceId === space.id);
  const typeId = input.typeId ?? types.find((t) => t.name === "Task")!.id;
  const board = s.boards.find((b) => b.spaceId === space.id)!;
  const firstCol = s.columns.filter((c) => c.boardId === board.id).sort((a, b) => a.position - b.position)[0];
  const statusId = input.statusId ?? firstCol.statusIds[0];
  let sprintId = input.sprintId ?? null;
  if (sprintId && !s.sprints.some((x) => x.id === sprintId && x.boardId === board.id && x.state !== "closed")) return fail("That sprint isn't open.");
  // sub-tasks live in their parent's sprint
  const parent = input.parentId ? s.items.find((x) => x.id === input.parentId) : null;
  if (parent && types.find((t) => t.id === typeId)?.level === -1) sprintId = parent.sprintId;

  const spaceItems = s.items.filter((i) => i.spaceId === space.id).sort(byRank);
  let prev: string | null = null, next: string | null = null;
  if (input.afterId) {
    const idx = spaceItems.findIndex((i) => i.id === input.afterId);
    prev = spaceItems[idx]?.rank ?? null; next = spaceItems[idx + 1]?.rank ?? null;
  } else if (input.position === "bottom") prev = spaceItems.at(-1)?.rank ?? null;
  else next = spaceItems[0]?.rank ?? null;

  const t = now(); const number = space.nextNumber;
  const it: T.WorkItem = {
    id: randomUUID(), orgId: space.orgId, spaceId: space.id, number, key: `${space.key}-${number}`,
    typeId, statusId, parentId: input.parentId ?? null, sprintId, summary: input.summary.trim(), description: input.description ?? "",
    priority: input.priority ?? 3, assigneeId: input.assigneeId ?? null, reporterId: uid, points: input.points ?? null,
    startDate: null, dueDate: input.dueDate ?? null, labels: input.labels ?? [], rank: uniqueRank(space.id, prev, next)[0],
    flagged: false, resolvedAt: null, deletedAt: null, createdAt: t, updatedAt: t,
  };
  const err = validate(it);
  if (err) return fail(err);
  if (statusOf(it).category === "done") it.resolvedAt = t;
  space.nextNumber++; s.items.push(it);
  logEvent(it.id, uid, "created", null, statusOf(it).name);
  watch(it.id, uid); watch(it.id, it.assigneeId);
  if (sprintId) s.sprintItems.push({ sprintId, workItemId: it.id, addedAfterStart: s.sprints.find((x) => x.id === sprintId)!.state === "active", pointsAtStart: null, outcome: null });
  if (it.assigneeId) notify({ userId: it.assigneeId, orgId: it.orgId, workItemId: it.id, actorId: uid, kind: "assigned", text: `assigned ${it.key} to you` });
  save(); return ok(view(it));
}

export type ItemPatch = Partial<Pick<T.WorkItem, "summary" | "description" | "statusId" | "typeId" | "parentId" | "sprintId" | "assigneeId" | "priority" | "points" | "startDate" | "dueDate" | "labels" | "flagged">>;
export async function updateWorkItem(uid: string, id: string, patch: ItemPatch, expectedUpdatedAt?: string): Promise<T.Result<T.ItemView>> {
  const s = db();
  const it = s.items.find((i) => i.id === id && !i.deletedAt);
  if (!it) return fail("This item no longer exists.");
  const space = s.spaces.find((x) => x.id === it.spaceId)!;
  if (!canWrite(spaceRole(uid, space))) return fail("You can view this item but not edit it.");
  if (expectedUpdatedAt && expectedUpdatedAt !== it.updatedAt) return fail("Someone else just changed this item. We've loaded their version. Try your change again.");
  if (patch.sprintId !== undefined && patch.sprintId !== it.sprintId && patch.sprintId) {
    const board = s.boards.find((b) => b.spaceId === space.id)!;
    if (!s.sprints.some((x) => x.id === patch.sprintId && x.boardId === board.id && x.state !== "closed")) return fail("That sprint isn't open.");
  }
  if (patch.statusId && patch.statusId !== it.statusId && space.enforceTransitions) {
    // no transition table in the slice: enforced flag only reserved for /settings/workflow
  }
  const next: T.WorkItem = { ...it, ...patch };
  if (patch.summary !== undefined) next.summary = patch.summary.trim();
  const err = validate(next);
  if (err) return fail(err);
  const tracked: (keyof ItemPatch)[] = ["summary", "statusId", "assigneeId", "sprintId", "points", "priority", "parentId", "dueDate", "typeId", "flagged"];
  const label = (f: string, v: unknown) => {
    if (v == null) return null;
    if (f === "statusId") return s.statuses.find((x) => x.id === v)?.name;
    if (f === "assigneeId") return userById(v as string)?.displayName;
    if (f === "sprintId") return s.sprints.find((x) => x.id === v)?.name;
    if (f === "parentId") return s.items.find((x) => x.id === v)?.key;
    if (f === "typeId") return s.workTypes.find((x) => x.id === v)?.name;
    if (f === "priority") return ["Highest", "High", "Medium", "Low", "Lowest"][(v as number) - 1];
    return v;
  };
  for (const f of tracked) if (f in patch && JSON.stringify(patch[f]) !== JSON.stringify(it[f])) logEvent(it.id, uid, f.replace(/Id$/, ""), label(f, it[f]), label(f, patch[f]));
  if (patch.description !== undefined && patch.description !== it.description) logEvent(it.id, uid, "description", null, null);

  // sprint membership bookkeeping (same as the after-write trigger)
  if (patch.sprintId !== undefined && patch.sprintId !== it.sprintId) {
    if (it.sprintId) { const si = s.sprintItems.find((x) => x.sprintId === it.sprintId && x.workItemId === it.id); if (si && !si.outcome) si.outcome = "removed"; }
    if (patch.sprintId) {
      const st = s.sprints.find((x) => x.id === patch.sprintId)!.state;
      const ex = s.sprintItems.find((x) => x.sprintId === patch.sprintId && x.workItemId === it.id);
      if (ex) ex.outcome = null; else s.sprintItems.push({ sprintId: patch.sprintId, workItemId: it.id, addedAfterStart: st === "active", pointsAtStart: null, outcome: null });
    }
    // sub-tasks follow their parent
    for (const c of s.items.filter((c) => c.parentId === it.id && typeOf(c).level === -1)) c.sprintId = patch.sprintId;
  }
  const before = it.assigneeId; const beforeStatus = it.statusId;
  Object.assign(it, next, { updatedAt: now() });
  const cat = statusOf(it).category;
  it.resolvedAt = cat === "done" ? it.resolvedAt ?? now() : null;
  if (it.assigneeId && it.assigneeId !== before) {
    watch(it.id, it.assigneeId);
    notify({ userId: it.assigneeId, orgId: it.orgId, workItemId: it.id, actorId: uid, kind: "assigned", text: `assigned ${it.key} to you` });
  }
  if (beforeStatus !== it.statusId && it.reporterId) notify({ userId: it.reporterId, orgId: it.orgId, workItemId: it.id, actorId: uid, kind: "status", text: `moved ${it.key} to ${statusOf(it).name}` });
  save(); return ok(view(it));
}

/** Drag-and-drop ranking. Items land between prevId and nextId (neighbours in the target list). */
export async function rankItems(uid: string, ids: string[], prevId: string | null, nextId: string | null, sprintId?: string | null): Promise<T.Result<{ ranks: string[] }>> {
  const s = db();
  const items = ids.map((id) => s.items.find((i) => i.id === id && !i.deletedAt)).filter(Boolean) as T.WorkItem[];
  if (!items.length) return fail("Nothing to move.");
  const space = s.spaces.find((x) => x.id === items[0].spaceId)!;
  if (!canWrite(spaceRole(uid, space))) return fail("You can view this space but not reorder it.");
  const prev = prevId ? s.items.find((i) => i.id === prevId)?.rank ?? null : null;
  const next = nextId ? s.items.find((i) => i.id === nextId)?.rank ?? null : null;
  if (prev && next && prev >= next) return fail("The list changed while you were dragging. Try again.");
  // free the moved items' own ranks first so they don't count as clashes
  items.forEach((i) => (i.rank = `~${i.id}`));
  const ranks = uniqueRank(space.id, prev, next, items.length);
  for (const [n, i] of items.entries()) {
    i.rank = ranks[n];
    if (sprintId !== undefined && sprintId !== i.sprintId) {
      const r = await updateWorkItem(uid, i.id, { sprintId });
      if (!r.ok) return r;
    } else i.updatedAt = now();
  }
  save(); return ok({ ranks });
}

/** Board drop: status = target column's first status (or keep if already mapped there), plus rank. */
export async function moveCard(uid: string, id: string, columnId: string, prevId: string | null, nextId: string | null): Promise<T.Result<T.ItemView>> {
  const s = db();
  const it = s.items.find((i) => i.id === id);
  if (!it) return fail("This item no longer exists.");
  const col = s.columns.find((c) => c.id === columnId);
  if (!col) return fail("That column no longer exists.");
  if (!col.statusIds.length) return fail(`No status is mapped to ${col.name}, so items can't move there.`);
  const r = await rankItems(uid, [id], prevId, nextId);
  if (!r.ok) return r;
  if (!col.statusIds.includes(it.statusId)) return updateWorkItem(uid, id, { statusId: col.statusIds[0] });
  save(); return ok(view(it));
}

export async function deleteWorkItem(uid: string, id: string, restore = false): Promise<T.Result<{ key: string }>> {
  const s = db();
  const it = s.items.find((i) => i.id === id);
  if (!it) return fail("This item no longer exists.");
  if (!canWrite(spaceRole(uid, s.spaces.find((x) => x.id === it.spaceId)!))) return fail("You can't delete items in this space.");
  it.deletedAt = restore ? null : now(); it.updatedAt = now();
  if (!restore) for (const c of s.items.filter((c) => c.parentId === it.id && typeOf(c).level === -1)) c.deletedAt = now();
  else for (const c of s.items.filter((c) => c.parentId === it.id && typeOf(c).level === -1)) c.deletedAt = null;
  logEvent(it.id, uid, restore ? "restored" : "deleted", null, null);
  save(); return ok({ key: it.key });
}

export async function addComment(uid: string, itemId: string, body: string): Promise<T.Result<T.Comment>> {
  const s = db();
  const it = s.items.find((i) => i.id === itemId && !i.deletedAt);
  if (!it) return fail("This item no longer exists.");
  const space = s.spaces.find((x) => x.id === it.spaceId)!;
  if (!canWrite(spaceRole(uid, space))) return fail("You can view this item but not comment on it.");
  if (!body.trim()) return fail("Write something first.");
  if (body.length > 10000) return fail("Comments are limited to 10,000 characters.");
  const c: T.Comment = { id: randomUUID(), workItemId: itemId, authorId: uid, body: body.trim(), createdAt: now(), editedAt: null };
  s.comments.push(c); watch(itemId, uid);
  const ctx = ctxFor(uid, space)!;
  const mentioned = ctx.people.filter((p) => body.includes(`@${p.displayName}`));
  for (const p of mentioned) notify({ userId: p.id, orgId: it.orgId, workItemId: it.id, actorId: uid, kind: "mention", text: `mentioned you on ${it.key}` });
  for (const w of s.watchers.filter((w) => w.workItemId === itemId && !mentioned.some((m) => m.id === w.userId)))
    notify({ userId: w.userId, orgId: it.orgId, workItemId: it.id, actorId: uid, kind: "comment", text: `commented on ${it.key}` });
  it.updatedAt = now();
  save(); return ok(c);
}

export async function toggleWatch(uid: string, itemId: string): Promise<T.Result<{ watching: boolean }>> {
  const s = db();
  const i = s.watchers.findIndex((w) => w.workItemId === itemId && w.userId === uid);
  if (i >= 0) s.watchers.splice(i, 1); else s.watchers.push({ workItemId: itemId, userId: uid });
  save(); return ok({ watching: i < 0 });
}

export async function markNotificationsRead(uid: string, ids?: string[]) {
  for (const n of db().notifications.filter((n) => n.userId === uid && !n.readAt && (!ids || ids.includes(n.id)))) n.readAt = now();
  save(); return ok(undefined);
}

// ---------------------------------------------------------------- sprints
function sprintSpace(sprintId: string) {
  const s = db();
  const sp = s.sprints.find((x) => x.id === sprintId);
  if (!sp) return null;
  const board = s.boards.find((b) => b.id === sp.boardId)!;
  return { sprint: sp, board, space: s.spaces.find((x) => x.id === board.spaceId)! };
}
export async function createSprint(uid: string, boardId: string): Promise<T.Result<T.Sprint>> {
  const s = db();
  const board = s.boards.find((b) => b.id === boardId);
  if (!board) return fail("Board not found.");
  const space = s.spaces.find((x) => x.id === board.spaceId)!;
  if (!canWrite(spaceRole(uid, space))) return fail("You can't plan sprints in this space.");
  const sp: T.Sprint = { id: randomUUID(), boardId, name: `${space.key} Sprint ${board.nextSprintNo}`, goal: null, state: "future", startAt: null, endAt: null, completedAt: null,
    position: Math.max(0, ...s.sprints.filter((x) => x.boardId === boardId).map((x) => x.position + 1)) };
  board.nextSprintNo++; s.sprints.push(sp);
  save(); return ok(sp);
}
export async function updateSprint(uid: string, sprintId: string, patch: { name?: string; goal?: string | null }): Promise<T.Result<T.Sprint>> {
  const x = sprintSpace(sprintId);
  if (!x) return fail("Sprint not found.");
  if (!canWrite(spaceRole(uid, x.space))) return fail("You can't edit sprints in this space.");
  if (x.sprint.state === "closed") return fail("Closed sprints can't be edited.");
  if (patch.name !== undefined && !patch.name.trim()) return fail("Give the sprint a name.");
  Object.assign(x.sprint, patch);
  save(); return ok(x.sprint);
}
export async function deleteSprint(uid: string, sprintId: string): Promise<T.Result<{ moved: number }>> {
  const x = sprintSpace(sprintId);
  if (!x) return fail("Sprint not found.");
  if (spaceRole(uid, x.space) !== "admin") return fail("Only space admins can delete sprints.");
  if (x.sprint.state !== "future") return fail("Only sprints that haven't started can be deleted.");
  const s = db(); let moved = 0;
  for (const i of s.items.filter((i) => i.sprintId === sprintId)) { i.sprintId = null; moved++; }
  s.sprints = s.sprints.filter((sp) => sp.id !== sprintId);
  save(); return ok({ moved });
}
export async function startSprint(uid: string, sprintId: string, input: { name: string; goal: string | null; startAt: string; endAt: string }): Promise<T.Result<T.Sprint>> {
  const x = sprintSpace(sprintId);
  if (!x) return fail("Sprint not found.");
  if (spaceRole(uid, x.space) !== "admin") return fail("Only space admins can start sprints.");
  if (x.sprint.state !== "future") return fail("This sprint has already started.");
  const s = db();
  if (s.sprints.some((sp) => sp.boardId === x.board.id && sp.state === "active")) return fail("Another sprint is already running. Complete it first.");
  if (!input.name.trim()) return fail("Give the sprint a name.");
  if (!(Date.parse(input.endAt) > Date.parse(input.startAt))) return fail("The end date must be after the start date.");
  if (!s.items.some((i) => i.sprintId === sprintId && !i.deletedAt)) return fail("Add at least one item to the sprint before starting it.");
  Object.assign(x.sprint, { state: "active", name: input.name.trim(), goal: input.goal?.trim() || null, startAt: input.startAt, endAt: input.endAt });
  for (const i of s.items.filter((i) => i.sprintId === sprintId)) {
    const si = s.sprintItems.find((y) => y.sprintId === sprintId && y.workItemId === i.id);
    if (si) Object.assign(si, { pointsAtStart: i.points, addedAfterStart: false });
    else s.sprintItems.push({ sprintId, workItemId: i.id, addedAfterStart: false, pointsAtStart: i.points, outcome: null });
  }
  for (const m of s.orgMembers.filter((m) => m.orgId === x.space.orgId)) notify({ userId: m.userId, orgId: x.space.orgId, workItemId: null, actorId: uid, kind: "sprint", text: `started ${x.sprint.name}` });
  save(); return ok(x.sprint);
}
/** "Complete" = status category done. dest: "backlog" | "new" | <future sprint id>. */
export async function completeSprint(uid: string, sprintId: string, dest: string): Promise<T.Result<{ completed: number; carriedOver: number; destination: string }>> {
  const x = sprintSpace(sprintId);
  if (!x) return fail("Sprint not found.");
  if (spaceRole(uid, x.space) !== "admin") return fail("Only space admins can complete sprints.");
  if (x.sprint.state !== "active") return fail("This sprint isn't running.");
  const summary = await getSprintSummary(uid, sprintId);
  if (!summary.ok) return summary;
  if (summary.data.blockers.length) return fail(`Finish or move the open sub-tasks under ${summary.data.blockers.join(", ")} first.`);
  const s = db();
  let target: T.Sprint | null = null;
  if (dest === "new") { const r = await createSprint(uid, x.board.id); if (!r.ok) return r; target = r.data; }
  else if (dest !== "backlog") {
    target = s.sprints.find((sp) => sp.id === dest && sp.boardId === x.board.id && sp.state === "future") ?? null;
    if (!target) return fail("Pick a sprint that hasn't started yet.");
  }
  let completed = 0, carriedOver = 0;
  for (const i of s.items.filter((i) => i.sprintId === sprintId && !i.deletedAt)) {
    const done = statusOf(i).category === "done";
    const si = s.sprintItems.find((y) => y.sprintId === sprintId && y.workItemId === i.id);
    if (si) si.outcome = done ? "completed" : "carried_over";
    if (typeOf(i).level === 0) { if (done) completed++; else carriedOver++; }
    if (!done) {
      i.sprintId = target?.id ?? null; i.updatedAt = now();
      logEvent(i.id, uid, "sprint", x.sprint.name, target?.name ?? null);
      if (target) s.sprintItems.push({ sprintId: target.id, workItemId: i.id, addedAfterStart: false, pointsAtStart: null, outcome: null });
    }
  }
  Object.assign(x.sprint, { state: "closed", completedAt: now() });
  save(); return ok({ completed, carriedOver, destination: target?.name ?? "Backlog" });
}

/** What the global Create dialog needs: every space this user can add to. */
export async function createTargets(uid: string) {
  const orgs = await listOrgs(uid);
  if (!orgs.length) return [];
  const s = db();
  return (await listSpaces(uid, orgs[0].id)).filter((sp) => canWrite(sp.role)).map((sp) => {
    const ctx = ctxFor(uid, sp)!;
    return {
      spaceId: sp.id, key: sp.key, name: sp.name, kind: sp.kind,
      types: ctx.types.map((t) => ({ id: t.id, name: t.name, icon: t.icon, level: t.level })),
      people: ctx.people.map((p) => ({ id: p.id, displayName: p.displayName })),
      sprints: s.sprints.filter((x) => x.boardId === ctx.board.id && x.state !== "closed").map((x) => ({ id: x.id, name: x.name, state: x.state })),
      epics: liveItems().filter((i) => i.spaceId === sp.id && typeOf(i).level === 1).map((i) => ({ id: i.id, key: i.key, summary: i.summary })),
    };
  });
}
