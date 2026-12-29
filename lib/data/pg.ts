import "server-only";
import { randomBytes, createHash } from "node:crypto";
import { generateNKeysBetween } from "fractional-indexing";
import type * as T from "./types";
import { CARD_FIELDS, moveAllowed } from "./types";
import { asService, asServiceFor, asUser, friendly, type Tx } from "./db";
import { suggestKey } from "../keys";
import postgres from "postgres";
import { isEmptyDoc, parseDoc, textToDoc } from "../rich-text";
import * as storage from "../storage";

/*
 * Postgres data layer. Same functions and shapes as the fake layer the screens were built on.
 * Reads and writes run asUser() so row level security applies; rules live in the database
 * (triggers, RPCs, column grants) and are mirrored here only to give friendly messages early.
 */

export { suggestKey };
const ok = <D>(data: D): T.Result<D> => ({ ok: true, data });
const fail = (error: string): T.Result<never> => ({ ok: false, error });
async function guard<D>(fn: () => Promise<T.Result<D>>): Promise<T.Result<D>> {
  try { return await fn(); } catch (e) { return fail(friendly(e)); }
}
const canWrite = (r: T.SpaceRole | null) => r === "admin" || r === "member";

// ---------------------------------------------------------------- row → view helpers
const userCols = (tx: Tx, alias: string) =>
  tx.unsafe(`case when ${alias}.id is null then null else jsonb_build_object('id', ${alias}.id, 'displayName', ${alias}.display_name, 'email', coalesce(${alias}.email, ''), 'avatarUrl', ${alias}.avatar_url, 'timeZone', ${alias}.time_zone) end`);

/** Items with everything a row, card or panel shows. `where` is a fragment on alias wi. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Frag = any; // a postgres.js query fragment
function items(tx: Tx, where: Frag, order?: Frag) {
  return tx<T.ItemView[]>`
    select wi.id, wi.org_id, wi.space_id, wi.number, sp.key || '-' || wi.number as key,
      wi.type_id, wi.status_id, wi.parent_id, wi.sprint_id, wi.summary, wi.description_text as description, wi.description as description_doc,
      wi.priority, wi.assignee_id, wi.reporter_id, wi.points::float8 as points, wi.start_date::text as start_date,
      wi.due_date::text as due_date, wi.labels, wi.rank, wi.flagged, wi.resolved_at, wi.deleted_at, wi.created_at, wi.updated_at,
      jsonb_build_object('id', wt.id, 'spaceId', wt.space_id, 'name', wt.name, 'level', wt.level, 'icon', wt.icon, 'position', wt.position) as type,
      jsonb_build_object('id', st.id, 'spaceId', st.space_id, 'name', st.name, 'category', st.category, 'position', st.position) as status,
      ${userCols(tx, "a")} as assignee, ${userCols(tx, "r")} as reporter,
      case when p.id is null then null else jsonb_build_object('id', p.id, 'key', psp.key || '-' || p.number, 'summary', p.summary) end as parent,
      case when pt.level = 1 then jsonb_build_object('id', p.id, 'key', psp.key || '-' || p.number, 'summary', p.summary)
           when gpt.level = 1 then jsonb_build_object('id', gp.id, 'key', gpsp.key || '-' || gp.number, 'summary', gp.summary) end as epic,
      (select count(*) from work_items c where c.parent_id = wi.id and c.deleted_at is null)::int as child_count,
      (select count(*) from work_items c join statuses cs on cs.id = c.status_id where c.parent_id = wi.id and c.deleted_at is null and cs.category = 'done')::int as child_done
    from work_items wi
    join spaces sp on sp.id = wi.space_id
    join work_types wt on wt.id = wi.type_id
    join statuses st on st.id = wi.status_id
    left join profiles a on a.id = wi.assignee_id
    left join profiles r on r.id = wi.reporter_id
    left join work_items p on p.id = wi.parent_id
    left join spaces psp on psp.id = p.space_id
    left join work_types pt on pt.id = p.type_id
    left join work_items gp on gp.id = p.parent_id
    left join spaces gpsp on gpsp.id = gp.space_id
    left join work_types gpt on gpt.id = gp.type_id
    where wi.deleted_at is null and ${where}
    order by ${order ?? tx`wi.rank`}`;
}

async function spaceRole(tx: Tx, spaceId: string): Promise<T.SpaceRole | null> {
  const [r] = await tx<{ role: T.SpaceRole | null }[]>`select space_role(${spaceId}) as role`;
  return r?.role ?? null;
}

async function ctxFor(tx: Tx, space: T.Space): Promise<T.SpaceContext | null> {
  const role = await spaceRole(tx, space.id);
  if (!role) return null;
  const [org] = await tx<T.Org[]>`select id, name, slug, plan, seat_limit from orgs where id = ${space.orgId}`;
  const types = (await tx<T.WorkType[]>`select id, space_id, name, level, icon, position, defaults from work_types where space_id = ${space.id} order by position`).map((t) => ({ ...t, defaults: cleanDefaults(t.defaults) }));
  const statuses = await tx<T.Status[]>`select id, space_id, name, category, position from statuses where space_id = ${space.id} order by position`;
  const [board] = await tx<T.Board[]>`select id, space_id, name, next_sprint_no from boards where space_id = ${space.id} order by created_at limit 1`;
  const columns = await tx<T.BoardColumn[]>`
    select c.id, c.board_id, c.name, c.position, c.wip_max,
      coalesce(array_agg(cs.status_id order by s.position) filter (where cs.status_id is not null), '{}') as status_ids
    from board_columns c left join column_statuses cs on cs.column_id = c.id left join statuses s on s.id = cs.status_id
    where c.board_id = ${board.id} group by c.id order by c.position`;
  // org members who can see the project (guests only if added to it)
  const people = await tx<T.User[]>`
    select p.id, p.display_name, coalesce(p.email, '') as email, p.avatar_url, p.time_zone
    from org_members om join profiles p on p.id = om.user_id
    where om.org_id = ${space.orgId}
      and (om.role <> 'guest' or exists (select 1 from space_members sm where sm.space_id = ${space.id} and sm.user_id = om.user_id))
    order by p.display_name`;
  const transitions = await tx<T.Transition[]>`select from_status_id as from, to_status_id as to from transitions where space_id = ${space.id}`;
  return { space, org, role, types, statuses, board, columns, people, transitions };
}

const spaceCols = (tx: Tx) => tx`s.id, s.org_id, s.key, s.name, s.kind, s.access, s.lead_id, s.next_number, s.enforce_transitions, s.created_at, s.updated_at, s.fields, s.card_fields`;
async function spaceByKey(tx: Tx, key: string) {
  // RLS on spaces already limits this to spaces the user can read; a key alone can exist in two orgs
  const rows = await tx<T.Space[]>`select ${spaceCols(tx)} from spaces s where s.key = ${key.toUpperCase()} order by s.created_at limit 1`;
  return rows[0] ?? null;
}
/** Distinguish "doesn't exist in your orgs" from "exists but you can't see it" (private project). */
async function spaceExistsInMyOrgs(uid: string, key: string) {
  return asService(async (tx) => (await tx`
    select 1 from spaces s join org_members om on om.org_id = s.org_id and om.user_id = ${uid} where s.key = ${key.toUpperCase()} limit 1`).length > 0);
}

// ---------------------------------------------------------------- reads
export async function getUser(uid: string): Promise<T.User | null> {
  const [u] = await asUser(uid, (tx) => tx<T.User[]>`select id, display_name, coalesce(email, '') as email, avatar_url, time_zone from profiles where id = ${uid}`);
  return u ?? null;
}
export async function getUserByEmail(email: string): Promise<T.User | null> {
  const [u] = await asService((tx) => tx<T.User[]>`select id, display_name, coalesce(email, '') as email, avatar_url, time_zone from profiles where lower(email) = lower(${email})`);
  return u ?? null;
}
/** Dev-only demo login list (gated by the caller). */
export async function listDemoUsers() {
  return asService((tx) => tx<(T.User & { role: T.OrgRole | null })[]>`
    select p.id, p.display_name, coalesce(p.email, '') as email, p.avatar_url, p.time_zone,
      (select role from org_members om where om.user_id = p.id order by created_at limit 1) as role
    from profiles p where p.email like '%@acme.test' order by p.created_at, p.display_name limit 6`);
}
export async function listOrgs(uid: string) {
  return asUser(uid, (tx) => tx<(T.Org & { role: T.OrgRole })[]>`
    select o.id, o.name, o.slug, o.plan, o.seat_limit, om.role from org_members om join orgs o on o.id = om.org_id
    where om.user_id = ${uid} order by om.created_at`);
}
export async function listSpaces(uid: string, orgId: string) {
  return asUser(uid, async (tx) => {
    const rows = await tx<(T.Space & { lead: T.User | null; role: T.SpaceRole; itemCount: number })[]>`
      select ${spaceCols(tx)}, ${userCols(tx, "l")} as lead, space_role(s.id) as role,
        (select count(*) from work_items w where w.space_id = s.id and w.deleted_at is null)::int as item_count
      from spaces s left join profiles l on l.id = s.lead_id
      where s.org_id = ${orgId} and s.archived_at is null order by s.name`;
    return rows;
  });
}
export async function getSpaceContext(uid: string, key: string): Promise<T.SpaceContext | "not_found" | "forbidden"> {
  const ctx = await asUser(uid, async (tx) => { const sp = await spaceByKey(tx, key); return sp ? ctxFor(tx, sp) : null; });
  if (ctx) return ctx;
  return (await spaceExistsInMyOrgs(uid, key)) ? "forbidden" : "not_found";
}

export async function getBacklog(uid: string, key: string): Promise<T.BacklogView | "not_found" | "forbidden"> {
  const ctx = await getSpaceContext(uid, key);
  if (typeof ctx === "string") return ctx;
  return asUser(uid, async (tx) => {
    const all = await items(tx, tx`wi.space_id = ${ctx.space.id}`);
    const top = all.filter((i) => i.type.level === 0);
    const sprints = await tx<T.Sprint[]>`
      select id, board_id, name, goal, state, start_at, end_at, completed_at, position from sprints
      where board_id = ${ctx.board.id} and state <> 'closed' order by (state = 'active') desc, position, created_at`;
    return {
      ctx,
      sprints: sprints.map((sp) => ({ ...sp, items: top.filter((i) => i.sprintId === sp.id) })),
      // backlog = not in a sprint, not done (by status category: columns can be in any order), not a sub-task
      backlog: top.filter((i) => !i.sprintId && i.status.category !== "done"),
      epics: all.filter((i) => i.type.level === 1),
    };
  });
}

export async function getBoard(uid: string, key: string): Promise<T.BoardView | "not_found" | "forbidden"> {
  const ctx = await getSpaceContext(uid, key);
  if (typeof ctx === "string") return ctx;
  return asUser(uid, async (tx) => {
    const sprints = await tx<T.Sprint[]>`select id, board_id, name, goal, state, start_at, end_at, completed_at, position from sprints where board_id = ${ctx.board.id} and state <> 'closed' order by position, created_at`;
    const sprint = ctx.space.kind === "scrum" ? sprints.find((s) => s.state === "active") ?? null : null;
    let list: T.ItemView[] = [];
    if (ctx.space.kind === "scrum") { if (sprint) list = await items(tx, tx`wi.sprint_id = ${sprint.id} and wt.level <= 0`); }
    else list = await items(tx, tx`wi.space_id = ${ctx.space.id} and wt.level <= 0 and (wi.resolved_at is null or wi.resolved_at > now() - interval '14 days')`);
    return { ctx, sprint, items: list, nextSprints: sprints.filter((s) => s.state === "future") };
  });
}

export async function listItems(uid: string, key: string) {
  const ctx = await getSpaceContext(uid, key);
  if (typeof ctx === "string") return ctx;
  const list = await asUser(uid, (tx) => items(tx, tx`wi.space_id = ${ctx.space.id}`, tx`wi.number desc`));
  return { ctx, items: list };
}

export async function getItemDetail(uid: string, itemKey: string): Promise<T.ItemDetail | "not_found" | "forbidden"> {
  const m = itemKey.toUpperCase().match(/^([A-Z][A-Z0-9]{1,9})-(\d{1,9})$/);
  if (!m) return "not_found";
  const ctx = await getSpaceContext(uid, m[1]);
  if (typeof ctx === "string") return ctx;
  return asUser(uid, async (tx) => {
    const [item] = await items(tx, tx`wi.space_id = ${ctx.space.id} and wi.number = ${Number(m[2])}`);
    if (!item) return "not_found" as const;
    const children = await items(tx, tx`wi.parent_id = ${item.id}`);
    const comments = await tx<(T.Comment & { author: T.User | null })[]>`
      select c.id, c.work_item_id, c.author_id, c.body_text as body, c.created_at, c.edited_at, ${userCols(tx, "a")} as author
      from comments c left join profiles a on a.id = c.author_id where c.work_item_id = ${item.id} order by c.created_at`;
    const events = await tx<(T.ItemEvent & { actor: T.User | null })[]>`
      select e.id::int as id, e.work_item_id, e.actor_id, e.field, e.from_value as from, e.to_value as to, e.created_at, ${userCols(tx, "a")} as actor
      from item_events e left join profiles a on a.id = e.actor_id where e.work_item_id = ${item.id} order by e.id desc limit 200`;
    // events store ids; show names
    const ids = [...new Set(events.flatMap((e) => ["status", "assignee", "sprint", "parent"].includes(e.field) ? [e.from, e.to] : []).filter((x): x is string => !!x && /^[0-9a-f-]{36}$/.test(x)))];
    const names = new Map<string, string>();
    if (ids.length) {
      const rows = await tx<{ id: string; label: string }[]>`
        select id, name as label from statuses where id = any(${ids}::uuid[])
        union all select id, display_name from profiles where id = any(${ids}::uuid[])
        union all select id, name from sprints where id = any(${ids}::uuid[])
        union all select w.id, s.key || '-' || w.number from work_items w join spaces s on s.id = w.space_id where w.id = any(${ids}::uuid[])`;
      rows.forEach((r) => names.set(r.id, r.label));
    }
    const pr = ["Highest", "High", "Medium", "Low", "Lowest"];
    const label = (f: string, v: string | null) => (v == null ? null : f === "priority" ? pr[Number(v) - 1] ?? v : names.get(v) ?? (/^[0-9a-f-]{36}$/.test(v) ? "(removed)" : v));
    const history = events.map((e) => ({ ...e, field: e.field === "due_date" ? "dueDate" : e.field, from: label(e.field, e.from), to: label(e.field, e.to) }));
    const sprints = await tx<T.Sprint[]>`
      select id, board_id, name, goal, state, start_at, end_at, completed_at, position from sprints
      where board_id = ${ctx.board.id} and (state <> 'closed' or id = ${item.sprintId}) order by position`;
    const epics = await items(tx, tx`wi.space_id = ${ctx.space.id} and wt.level = 1`);
    const [w] = await tx`select 1 from watchers where work_item_id = ${item.id} and user_id = ${uid}`;
    const attachments = await tx<T.Attachment[]>`
      select a.id, a.filename, a.mime_type, a.size_bytes::int as size_bytes, a.created_at, a.uploader_id, p.display_name as uploader
      from attachments a left join profiles p on p.id = a.uploader_id where a.work_item_id = ${item.id} order by a.created_at`;
    // RLS on item_links only returns links whose other end this user can read
    const links = await tx<T.ItemLink[]>`
      select l.id, l.kind, case when l.source_id = ${item.id} then 'outward' else 'inward' end as direction,
        jsonb_build_object('id', o.id, 'key', s.key || '-' || o.number, 'summary', o.summary, 'status', st.name, 'category', st.category, 'typeIcon', wt.icon) as other
      from item_links l
      join work_items o on o.id = case when l.source_id = ${item.id} then l.target_id else l.source_id end and o.deleted_at is null
      join spaces s on s.id = o.space_id join statuses st on st.id = o.status_id join work_types wt on wt.id = o.type_id
      where l.source_id = ${item.id} or l.target_id = ${item.id} order by l.kind, l.created_at`;
    return { item, children, comments, history, ctx, sprints, epics, watching: !!w, attachments, links, me: uid };
  });
}

export async function getSprintSummary(uid: string, sprintId: string): Promise<T.Result<T.SprintSummary>> {
  return guard(() => asUser(uid, async (tx) => {
    const [sprint] = await tx<T.Sprint[]>`select id, board_id, name, goal, state, start_at, end_at, completed_at, position from sprints where id = ${sprintId}`;
    if (!sprint) return fail("Sprint not found.");
    const [c] = await tx<{ done: number; open: number }[]>`
      select count(*) filter (where st.category = 'done')::int as done, count(*) filter (where st.category <> 'done')::int as open
      from work_items wi join work_types wt on wt.id = wi.type_id join statuses st on st.id = wi.status_id
      where wi.sprint_id = ${sprintId} and wi.deleted_at is null and wt.level = 0`;
    const blockers = await tx<{ key: string }[]>`
      select distinct sp.key || '-' || p.number as key
      from work_items p join statuses ps on ps.id = p.status_id and ps.category = 'done'
      join work_items ch on ch.parent_id = p.id and ch.deleted_at is null
      join statuses cs on cs.id = ch.status_id and cs.category <> 'done'
      join spaces sp on sp.id = p.space_id
      where p.sprint_id = ${sprintId} and p.deleted_at is null`;
    return ok({ sprint, done: c.done, open: c.open, blockers: blockers.map((b) => b.key) });
  }));
}

export async function forYou(uid: string) {
  const orgs = await listOrgs(uid);
  if (!orgs.length) return null;
  const org = orgs[0];
  const spaces = await listSpaces(uid, org.id);
  return asUser(uid, async (tx) => ({
    org, spaces,
    assigned: await items(tx, tx`wi.org_id = ${org.id} and wi.assignee_id = ${uid} and st.category <> 'done'`, tx`wi.priority, wi.updated_at desc`),
    recent: await items(tx, tx`wi.org_id = ${org.id} and wi.updated_at > now() - interval '30 days'`, tx`wi.updated_at desc limit 12`),
  }));
}

/** Our own query language: free text plus field:value. Compiled to parameterised SQL. */
export async function search(uid: string, q: string): Promise<T.Result<{ items: T.ItemView[]; terms: string[] }>> {
  const tokens = q.match(/(\w+:"[^"]*"|\w+:\S+|"[^"]*"|\S+)/g) ?? [];
  const known = ["status", "assignee", "type", "project", "label", "priority", "sprint"];
  const filters: [string, string][] = []; const text: string[] = [];
  for (const t of tokens) {
    const m = t.match(/^(\w+):(.*)$/);
    if (m) {
      // "space" is the old name for "project": filters saved before the rename still use it
      const field = m[1].toLowerCase() === "space" ? "project" : m[1].toLowerCase();
      if (!known.includes(field)) return fail(`Unknown field “${m[1]}”. Try: ${known.join(", ")}.`);
      filters.push([field, m[2].replace(/^"|"$/g, "").toLowerCase()]);
    } else text.push(t.replace(/^"|"$/g, ""));
  }
  const orgs = await listOrgs(uid);
  if (!orgs.length) return ok({ items: [], terms: [] });
  return guard(() => asUser(uid, async (tx) => {
    let where: Frag = tx`wi.org_id = ${orgs[0].id}`;
    const pr = ["highest", "high", "medium", "low", "lowest"];
    for (const [f, v] of filters) {
      const like = `%${v.replace(/[%_\\]/g, "\\$&")}%`;
      const c =
        f === "status" ? tx`(lower(st.name) = ${v} or st.category = ${v.replace(/\s+/g, "_")})`
        : f === "assignee" ? (v === "me" ? tx`wi.assignee_id = ${uid}` : v === "none" ? tx`wi.assignee_id is null` : tx`lower(a.display_name) like ${like}`)
        : f === "type" ? tx`lower(wt.name) like ${v.replace(/[%_\\]/g, "\\$&") + "%"}`
        : f === "project" ? tx`lower(sp.key) = ${v}`
        : f === "label" ? tx`exists (select 1 from unnest(wi.labels) l where lower(l) = ${v})`
        : f === "priority" ? tx`wi.priority = ${pr.includes(v) ? pr.indexOf(v) + 1 : Number(v) || 0}`
        : v === "none" ? tx`wi.sprint_id is null` : v === "active" ? tx`exists (select 1 from sprints s2 where s2.id = wi.sprint_id and s2.state = 'active')` : tx`false`;
      where = tx`${where} and ${c}`;
    }
    if (text.length) where = tx`${where} and (wi.search @@ websearch_to_tsquery('simple', ${text.join(" ")}) or (sp.key || '-' || wi.number) = ${text.join(" ").toUpperCase()})`;
    const found = await items(tx, where, tx`wi.updated_at desc limit 200`);
    return ok({ items: found, terms: text });
  }));
}

export async function listNotifications(uid: string) {
  return asUser(uid, (tx) => tx<(T.Notification & { actor: T.User | null; itemKey: string | null })[]>`
    select n.id, n.user_id, n.org_id, n.work_item_id, n.actor_id, n.kind, coalesce(n.payload ->> 'text', '') as text, n.read_at, n.created_at,
      ${userCols(tx, "a")} as actor, (select s.key || '-' || w.number from work_items w join spaces s on s.id = w.space_id where w.id = n.work_item_id) as item_key
    from notifications n left join profiles a on a.id = n.actor_id
    where n.user_id = ${uid} order by n.created_at desc limit 30`);
}

export async function listPeople(uid: string, orgId: string) {
  return asUser(uid, async (tx) => {
    const [me] = await tx<{ role: T.OrgRole | null }[]>`select org_role(${orgId}) as role`;
    if (!me?.role) return null;
    const members = await tx<(T.OrgMember & { user: T.User })[]>`
      select om.org_id, om.user_id, om.role, jsonb_build_object('id', p.id, 'displayName', p.display_name, 'email', coalesce(p.email, ''), 'avatarUrl', p.avatar_url, 'timeZone', p.time_zone) as user
      from org_members om join profiles p on p.id = om.user_id where om.org_id = ${orgId} order by om.created_at`;
    // invites are admin-only under RLS; members simply see none
    const invites = await tx<T.Invite[]>`select id, org_id, email, role, created_at, accepted_at from invites where org_id = ${orgId} and accepted_at is null order by created_at`;
    return { members, invites, myRole: me.role };
  });
}

// ---------------------------------------------------------------- tenancy writes
/** Called after every sign-in: makes sure a profile exists and accepts pending invites for a verified email. */
export async function onSignIn(user: { id: string; email: string; name?: string | null }) {
  return asService(async (tx) => {
    await tx`insert into profiles (id, display_name, email) values (${user.id}, ${user.name || user.email.split("@")[0]}, ${user.email})
             on conflict (id) do update set email = excluded.email`;
    const invites = await tx<{ id: string; orgId: string; role: T.OrgRole }[]>`
      select id, org_id, role from invites where lower(email) = lower(${user.email}) and accepted_at is null and expires_at > now()`;
    for (const inv of invites) {
      await tx`insert into org_members (org_id, user_id, role) values (${inv.orgId}, ${user.id}, ${inv.role}) on conflict do nothing`;
      await tx`update invites set accepted_at = now() where id = ${inv.id}`;
    }
    return invites.length;
  });
}

/** Dev-only sign-up (demo login). Real sign-up goes through Supabase Auth. */
export async function signUp(displayName: string, email: string): Promise<T.Result<T.User>> {
  return guard(() => asService(async (tx) => {
    const [exists] = await tx`select 1 from auth.users where lower(email) = lower(${email})`;
    if (exists) return fail("An account with that email already exists. Sign in instead.");
    const [u] = await tx<{ id: string }[]>`insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), ${email}, ${tx.json({ full_name: displayName })}) returning id`;
    const user = { id: u.id, displayName, email, timeZone: "UTC" } as T.User;
    await tx`update profiles set display_name = ${displayName} where id = ${u.id}`;
    return ok(user);
  })).then(async (r) => { if (r.ok) await onSignIn({ id: r.data.id, email, name: displayName }); return r; });
}

export async function createOrg(uid: string, name: string): Promise<T.Result<T.Org>> {
  return guard(() => asService(async (tx) => {
    let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 36) || "team";
    while (slug.length < 3) slug += "x";
    const base = slug; let n = 1;
    while ((await tx`select 1 from orgs where slug = ${slug}`).length) slug = `${base}-${++n}`;
    const [org] = await tx<T.Org[]>`insert into orgs (name, slug, created_by) values (${name}, ${slug}, ${uid}) returning id, name, slug, plan, seat_limit`;
    await tx`insert into org_members (org_id, user_id, role) values (${org.id}, ${uid}, 'owner')`;
    return ok(org);
  }));
}

export async function keyAvailable(uid: string, orgId: string, key: string): Promise<T.Result<{ available: boolean; suggestion?: string }>> {
  const k = key.toUpperCase();
  if (!/^[A-Z][A-Z0-9]{1,9}$/.test(k)) return fail("Use 2–10 letters or digits, starting with a letter.");
  return guard<{ available: boolean; suggestion?: string }>(() => asUser(uid, async (tx) => {
    const [r] = await tx<{ role: string | null }[]>`select org_role(${orgId}) as role`;
    if (!r?.role) return fail("You’re not in that team.");
    // keys must be unique across the org, including private projects this user can't see
    const taken = async (x: string) => (await asService((s) => s`select 1 from spaces where org_id = ${orgId} and key = ${x}`)).length > 0;
    if (!(await taken(k))) return ok({ available: true });
    let i = 2; while (await taken(`${k.slice(0, 9)}${i}`)) i++;
    return ok({ available: false, suggestion: `${k.slice(0, 9)}${i}` });
  }));
}

export async function createSpace(uid: string, orgId: string, input: { key: string; name: string; kind: "scrum" | "kanban" }): Promise<T.Result<T.Space>> {
  const avail = await keyAvailable(uid, orgId, input.key);
  if (!avail.ok) return avail;
  if (!avail.data.available) return fail(`The key ${input.key.toUpperCase()} is already used. Try ${avail.data.suggestion}.`);
  return guard(() => asUser(uid, async (tx) => {
    const [r] = await tx<{ role: string | null }[]>`select org_role(${orgId}) as role`;
    if (!r?.role || r.role === "guest") return fail("Only members can create projects.");
    const [{ id }] = await tx<{ id: string }[]>`select create_space(${orgId}, ${input.key}, ${input.name}, ${input.kind}) as id`;
    // simple by default: scrum projects need points for planning and reports; nothing else optional is on
    if (input.kind === "scrum") await tx`update spaces set fields = fields || '{"points": true}'::jsonb where id = ${id}`;
    const [sp] = await tx<T.Space[]>`select ${spaceCols(tx)} from spaces s where s.id = ${id}`;
    return ok(sp);
  }));
}

export async function inviteMembers(uid: string, orgId: string, emails: string[]): Promise<T.Result<{ invited: number; skipped: string[]; tokens: { email: string; token: string }[] }>> {
  return guard(async () => {
    const allowed = await asUser(uid, async (tx) => {
      const [r] = await tx<{ role: string | null; ok: boolean }[]>`select org_role(${orgId}) as role, hit_rate_limit('invite', 30, 3600) as ok`;
      return r.role === "owner" || r.role === "admin" ? (r.ok ? "yes" : "rate") : "no";
    });
    if (allowed === "no") return fail("Only admins can invite people.");
    if (allowed === "rate") return fail("That’s a lot of invites in an hour. Try again later.");
    return asService(async (tx) => {
      const [org] = await tx<T.Org[]>`select id, name, slug, plan, seat_limit from orgs where id = ${orgId}`;
      const [{ used }] = await tx<{ used: number }[]>`
        select ((select count(*) from org_members where org_id = ${orgId}) + (select count(*) from invites where org_id = ${orgId} and accepted_at is null and expires_at > now()))::int as used`;
      const skipped: string[] = []; const tokens: { email: string; token: string }[] = []; let invited = 0, newOnes = 0; // re-sends don't take a new seat
      for (const raw of emails) {
        const email = raw.trim().toLowerCase();
        if (!email) continue;
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { skipped.push(`${email} (not an email)`); continue; }
        if ((await tx`select 1 from org_members om join profiles p on p.id = om.user_id where om.org_id = ${orgId} and lower(p.email) = ${email}`).length) { skipped.push(`${email} (already a member)`); continue; }
        const [open] = await tx<{ id: string }[]>`select id from invites where org_id = ${orgId} and lower(email) = ${email} and accepted_at is null and expires_at > now()`;
        if (open) {
          // already invited: send again with a fresh link (the old one stops working)
          const token = randomBytes(24).toString("base64url");
          await tx`update invites set token_hash = ${createHash("sha256").update(token).digest("hex")}, expires_at = now() + interval '7 days', invited_by = ${uid} where id = ${open.id}`;
          tokens.push({ email, token }); invited++;
          continue;
        }
        if (used + newOnes >= org.seatLimit) { skipped.push(`${email} (seat limit of ${org.seatLimit} reached)`); continue; }
        await tx`delete from invites where org_id = ${orgId} and lower(email) = ${email} and accepted_at is null`; // expired leftovers
        const token = randomBytes(24).toString("base64url");
        await tx`insert into invites (org_id, email, role, token_hash, invited_by) values (${orgId}, ${email}, 'member', ${createHash("sha256").update(token).digest("hex")}, ${uid})`;
        tokens.push({ email, token }); invited++; newOnes++;
      }
      return ok({ invited, skipped, tokens });
    });
  });
}

/** Invite link: the signed-in user joins if the invite is valid. Email must match (case-insensitive). */
export async function acceptInvite(uid: string, token: string): Promise<T.Result<{ orgName: string }>> {
  return guard(() => asService(async (tx) => {
    const hash = createHash("sha256").update(token).digest("hex");
    const [inv] = await tx<{ id: string; orgId: string; email: string; role: T.OrgRole; acceptedAt: string | null; expiresAt: string; orgName: string }[]>`
      select i.id, i.org_id, i.email, i.role, i.accepted_at, i.expires_at, o.name as org_name from invites i join orgs o on o.id = i.org_id where i.token_hash = ${hash}`;
    if (!inv) return fail("This invite link isn’t valid. Ask for a new one.");
    if (inv.acceptedAt) return fail("This invite has already been used.");
    if (Date.parse(inv.expiresAt) < Date.now()) return fail("This invite has expired. Ask for a new one.");
    const [p] = await tx<{ email: string }[]>`select email from profiles where id = ${uid}`;
    if (p?.email?.toLowerCase() !== inv.email.toLowerCase()) return fail(`This invite is for ${inv.email}. Sign in with that address to accept it.`);
    await tx`insert into org_members (org_id, user_id, role) values (${inv.orgId}, ${uid}, ${inv.role}) on conflict do nothing`;
    await tx`update invites set accepted_at = now() where id = ${inv.id}`;
    return ok({ orgName: inv.orgName });
  }));
}

// ---------------------------------------------------------------- notifications (service: one user writes for another)
async function notify(rows: { userId: string; orgId: string; workItemId: string | null; actorId: string; kind: T.Notification["kind"]; text: string }[]) {
  const list = rows.filter((r) => r.userId !== r.actorId);
  if (!list.length) return;
  await asService((tx) => tx`insert into notifications ${tx(list.map((r) => ({ user_id: r.userId, org_id: r.orgId, work_item_id: r.workItemId, actor_id: r.actorId, kind: r.kind, payload: tx.json({ text: r.text }) })))}`);
}

// ---------------------------------------------------------------- work item writes
async function ranksBetween(tx: Tx, spaceId: string, prev: string | null, next: string | null, n = 1) {
  // Deleted items keep their rank (they can be restored) but RLS hides them, so look for clashes as the
  // table owner. Only ranks are read, and the user's role is put back before anything is written.
  await tx`select set_config('role', 'none', true)`;
  const keys = await freeRanks(tx, spaceId, prev, next, n);
  await tx`select set_config('role', 'authenticated', true)`;
  return keys;
}
async function freeRanks(tx: Tx, spaceId: string, prev: string | null, next: string | null, n: number) {
  // Ranks are global per project; the target list may be empty or have other lists' items between its
  // neighbours. If the gap holds an existing rank, narrow to the gap between two adjacent ranks,
  // which is always free.
  const keys = generateNKeysBetween(prev, next, n);
  const [clash] = await tx<{ rank: string }[]>`select rank from work_items where space_id = ${spaceId} and rank = any(${keys}::text[]) order by rank limit 1`;
  if (!clash) return keys;
  const [after] = await tx<{ rank: string }[]>`select rank from work_items where space_id = ${spaceId} and rank > ${clash.rank} order by rank limit 1`;
  const upper = after && (next === null || after.rank < next) ? after.rank : next;
  return generateNKeysBetween(clash.rank, upper, n);
}
const rankOf = async (tx: Tx, id: string | null | undefined) => (id ? (await tx<{ rank: string }[]>`select rank from work_items where id = ${id}`)[0]?.rank ?? null : null);

export type CreateInput = {
  spaceId: string; typeId?: string; summary: string; description?: string; statusId?: string; parentId?: string | null;
  sprintId?: string | null; assigneeId?: string | null; priority?: T.Priority; points?: number | null; labels?: string[];
  dueDate?: string | null; afterId?: string | null; position?: "top" | "bottom";
};
export async function createWorkItem(uid: string, input: CreateInput): Promise<T.Result<T.ItemView>> {
  const r = await guard(() => asUser(uid, async (tx) => {
    const role = await spaceRole(tx, input.spaceId);
    if (!role) return fail("Project not found.");
    if (!canWrite(role)) return fail("You can view this project but not add to it.");
    const [rl] = await tx<{ ok: boolean }[]>`select hit_rate_limit('create_item', 120, 60) as ok`;
    if (!rl.ok) return fail("You’re creating items very fast. Wait a moment and try again.");
    const typeId = input.typeId ?? (await tx<{ id: string }[]>`select id from work_types where space_id = ${input.spaceId} and name = 'Task'`)[0]?.id;
    const statusId = input.statusId ?? (await tx<{ id: string }[]>`
      select s.id from statuses s left join column_statuses cs on cs.status_id = s.id left join board_columns c on c.id = cs.column_id
      where s.space_id = ${input.spaceId} order by (s.category = 'done'), c.position nulls last, s.position limit 1`)[0]?.id;
    let sprintId = input.sprintId ?? null;
    const [lvl] = await tx<{ level: number; defaults: unknown; fields: T.SpaceFields }[]>`
      select t.level, t.defaults, s.fields from work_types t join spaces s on s.id = t.space_id where t.id = ${typeId} and t.space_id = ${input.spaceId}`;
    if (!lvl) return fail("Pick a work type from this project.");
    const d = cleanDefaults(lvl.defaults);
    // BUG-020: a default for a field the project has switched off isn't applied
    if (!lvl.fields.labels) delete d.labels;
    if (!lvl.fields.points) delete d.points;
    // a default assignee only applies if they can still work in this project
    const defAssignee = d.assignee === "creator" ? uid : d.assignee ?? null;
    const assigneeId = input.assigneeId !== undefined ? input.assigneeId
      : defAssignee && canWrite((await tx<{ role: T.SpaceRole | null }[]>`select space_role_of(${input.spaceId}, ${defAssignee}) as role`)[0]?.role ?? null) ? defAssignee : null;
    const description = input.description?.trim() ? input.description : d.description ?? "";
    if (input.parentId && lvl?.level === -1) sprintId = (await tx<{ sprintId: string | null }[]>`select sprint_id from work_items where id = ${input.parentId}`)[0]?.sprintId ?? null;
    let prev: string | null = null, next: string | null = null;
    if (input.afterId) {
      prev = await rankOf(tx, input.afterId);
      next = (await tx<{ rank: string }[]>`select rank from work_items where space_id = ${input.spaceId} and rank > ${prev} order by rank limit 1`)[0]?.rank ?? null;
    } else if (input.position === "bottom") prev = (await tx<{ rank: string }[]>`select rank from work_items where space_id = ${input.spaceId} order by rank desc limit 1`)[0]?.rank ?? null;
    else next = (await tx<{ rank: string }[]>`select rank from work_items where space_id = ${input.spaceId} order by rank limit 1`)[0]?.rank ?? null;
    const [rank] = await ranksBetween(tx, input.spaceId, prev, next);
    const [row] = await tx<{ id: string }[]>`
      insert into work_items (org_id, space_id, number, type_id, status_id, parent_id, sprint_id, summary, description, description_text, priority, assignee_id, points, labels, due_date, rank)
      values ('00000000-0000-0000-0000-000000000000', ${input.spaceId}, 0, ${typeId}, ${statusId}, ${input.parentId ?? null}, ${sprintId}, ${input.summary.trim()},
              ${description.trim() ? tx.json(textToDoc(description) as unknown as postgres.JSONValue) : null}, ${description}, ${input.priority ?? d.priority ?? 3}, ${assigneeId}, ${input.points !== undefined ? input.points : d.points ?? null}, ${input.labels ?? d.labels ?? []}::text[], ${input.dueDate ?? null}, ${rank})
      returning id`;
    const [view] = await items(tx, tx`wi.id = ${row.id}`);
    return ok(view);
  }));
  if (r.ok && r.data.assigneeId) await notify([{ userId: r.data.assigneeId, orgId: r.data.orgId, workItemId: r.data.id, actorId: uid, kind: "assigned", text: `assigned ${r.data.key} to you` }]);
  return r;
}

export type ItemPatch = Partial<Pick<T.WorkItem, "summary" | "description" | "descriptionDoc" | "statusId" | "typeId" | "parentId" | "sprintId" | "assigneeId" | "priority" | "points" | "startDate" | "dueDate" | "labels" | "flagged">>;
export async function updateWorkItem(uid: string, id: string, patch: ItemPatch, expectedUpdatedAt?: string): Promise<T.Result<T.ItemView>> {
  let before: T.ItemView | undefined;
  const r = await guard(() => asUser(uid, async (tx) => {
    [before] = await items(tx, tx`wi.id = ${id}`);
    if (!before) return fail("This item no longer exists.");
    if (!canWrite(await spaceRole(tx, before.spaceId))) return fail("You can view this item but not edit it.");
    const from = patch.startDate !== undefined ? patch.startDate : before.startDate, to = patch.dueDate !== undefined ? patch.dueDate : before.dueDate;
    if ((patch.startDate !== undefined || patch.dueDate !== undefined) && from && to && from > to) return fail("The start date has to be on or before the due date.");
    const cols: Record<string, unknown> = {};
    const map: [keyof ItemPatch, string][] = [["summary", "summary"], ["description", "description_text"], ["statusId", "status_id"], ["typeId", "type_id"], ["parentId", "parent_id"],
      ["sprintId", "sprint_id"], ["assigneeId", "assignee_id"], ["priority", "priority"], ["points", "points"], ["startDate", "start_date"], ["dueDate", "due_date"], ["labels", "labels"], ["flagged", "flagged"]];
    for (const [k, c] of map) if (k in patch && k !== "labels") cols[c] = k === "summary" ? String(patch.summary).trim() : patch[k];
    if (patch.description !== undefined && patch.descriptionDoc === undefined) cols.description = patch.description.trim() ? tx.json(textToDoc(patch.description) as unknown as postgres.JSONValue) : null;
    if (patch.descriptionDoc !== undefined) {
      const parsed = patch.descriptionDoc ? parseDoc(patch.descriptionDoc) : null;
      if (parsed && !parsed.ok) return fail(parsed.error);
      cols.description = parsed && !isEmptyDoc(parsed.doc) ? tx.json(parsed.doc as unknown as postgres.JSONValue) : null;
      cols.description_text = parsed ? parsed.text : "";
    }
    if (patch.labels) await tx`update work_items set labels = ${patch.labels}::text[] where id = ${id}`;
    if (!Object.keys(cols).length) { const [after] = await items(tx, tx`wi.id = ${id}`); return ok(after); }
    const res = expectedUpdatedAt
      ? await tx`update work_items set ${tx(cols)} where id = ${id} and date_trunc('milliseconds', updated_at) = ${expectedUpdatedAt}::timestamptz returning id`
      : await tx`update work_items set ${tx(cols)} where id = ${id} returning id`;
    if (!res.length) return fail("Someone else just changed this item. We’ve loaded their version. Try your change again.");
    const [after] = await items(tx, tx`wi.id = ${id}`);
    return ok(after);
  }));
  if (r.ok && before) {
    const a = r.data, n: Parameters<typeof notify>[0] = [];
    if (a.assigneeId && a.assigneeId !== before.assigneeId) n.push({ userId: a.assigneeId, orgId: a.orgId, workItemId: a.id, actorId: uid, kind: "assigned", text: `assigned ${a.key} to you` });
    if (a.statusId !== before.statusId && a.reporterId) n.push({ userId: a.reporterId, orgId: a.orgId, workItemId: a.id, actorId: uid, kind: "status", text: `moved ${a.key} to ${a.status.name}` });
    await notify(n);
  }
  return r;
}

export async function rankItems(uid: string, ids: string[], prevId: string | null, nextId: string | null, sprintId?: string | null): Promise<T.Result<{ ranks: string[] }>> {
  return guard(() => asUser(uid, async (tx) => {
    const rows = await tx<{ id: string; spaceId: string }[]>`select id, space_id from work_items where id = any(${ids}::uuid[]) and deleted_at is null`;
    if (!rows.length) return fail("Nothing to move.");
    if (!canWrite(await spaceRole(tx, rows[0].spaceId))) return fail("You can view this project but not reorder it.");
    const prev = await rankOf(tx, prevId), next = await rankOf(tx, nextId);
    if (prev && next && prev >= next) return fail("The list changed while you were dragging. Try again.");
    const ranks = await ranksBetween(tx, rows[0].spaceId, prev, next, ids.length);
    for (const [i, itemId] of ids.entries()) {
      if (sprintId !== undefined) await tx`update work_items set rank = ${ranks[i]}, sprint_id = ${sprintId} where id = ${itemId}`;
      else await tx`update work_items set rank = ${ranks[i]} where id = ${itemId}`;
    }
    return ok({ ranks });
  }));
}

export async function moveCard(uid: string, id: string, columnId: string, prevId: string | null, nextId: string | null): Promise<T.Result<T.ItemView>> {
  const statuses = await asUser(uid, (tx) => tx<{ statusId: string }[]>`
    select cs.status_id from column_statuses cs join statuses s on s.id = cs.status_id where cs.column_id = ${columnId} order by s.position`);
  if (!statuses.length) return fail("No status is mapped to that column, so items can’t move there.");
  const { current, rules } = await asUser(uid, async (tx) => ({
    current: (await tx<{ statusId: string; enforceTransitions: boolean }[]>`select w.status_id, s.enforce_transitions from work_items w join spaces s on s.id = w.space_id where w.id = ${id}`)[0],
    rules: await tx<T.Transition[]>`select from_status_id as from, to_status_id as to from transitions where space_id = (select space_id from work_items where id = ${id})`,
  }));
  const changes = current && !statuses.some((s) => s.statusId === current.statusId);
  // with restricted moves, use the first status in the column this item may move to
  const target = changes ? statuses.find((s) => moveAllowed({ space: current, transitions: rules }, current.statusId, s.statusId)) : undefined;
  if (changes && !target) return fail("The workflow doesn’t allow that move.");
  const r = await rankItems(uid, [id], prevId, nextId);
  if (!r.ok) return r;
  if (target) return updateWorkItem(uid, id, { statusId: target.statusId });
  const [v] = await asUser(uid, (tx) => items(tx, tx`wi.id = ${id}`));
  return v ? ok(v) : fail("This item no longer exists.");
}

export async function deleteWorkItem(uid: string, id: string, restore = false): Promise<T.Result<{ key: string }>> {
  return guard(() => asUser(uid, async (tx) => {
    const [{ key }] = await tx<{ key: string }[]>`select set_work_item_deleted(${id}, ${!restore}) as key`;
    return ok({ key });
  }));
}

export async function addComment(uid: string, itemId: string, body: string): Promise<T.Result<T.Comment>> {
  if (!body.trim()) return fail("Write something first.");
  if (body.length > 10000) return fail("Comments are limited to 10,000 characters.");
  let ctxInfo: { orgId: string; key: string; people: { id: string; displayName: string }[]; watchers: string[] } | undefined;
  const r = await guard(() => asUser(uid, async (tx) => {
    const [it] = await items(tx, tx`wi.id = ${itemId}`);
    if (!it) return fail("This item no longer exists.");
    if (!canWrite(await spaceRole(tx, it.spaceId))) return fail("You can view this item but not comment on it.");
    const [rl] = await tx<{ ok: boolean }[]>`select hit_rate_limit('comment', 30, 60) as ok`;
    if (!rl.ok) return fail("You’re commenting very fast. Wait a minute and try again.");
    const [c] = await tx<T.Comment[]>`
      insert into comments (work_item_id, author_id, body, body_text) values (${itemId}, ${uid}, ${tx.json({ type: "text", text: body.trim() })}, ${body.trim()})
      returning id, work_item_id, author_id, body_text as body, created_at, edited_at`;
    await tx`insert into watchers (work_item_id, user_id) values (${itemId}, ${uid}) on conflict do nothing`;
    const people = await tx<{ id: string; displayName: string }[]>`select p.id, p.display_name from org_members om join profiles p on p.id = om.user_id where om.org_id = ${it.orgId}`;
    const watchers = (await tx<{ userId: string }[]>`select user_id from watchers where work_item_id = ${itemId}`).map((w) => w.userId);
    ctxInfo = { orgId: it.orgId, key: it.key, people, watchers };
    return ok(c);
  }));
  if (r.ok && ctxInfo) {
    const mentioned = ctxInfo.people.filter((p) => body.includes(`@${p.displayName}`));
    await notify([
      ...mentioned.map((p) => ({ userId: p.id, orgId: ctxInfo!.orgId, workItemId: itemId, actorId: uid, kind: "mention" as const, text: `mentioned you on ${ctxInfo!.key}` })),
      ...ctxInfo.watchers.filter((w) => !mentioned.some((m) => m.id === w)).map((w) => ({ userId: w, orgId: ctxInfo!.orgId, workItemId: itemId, actorId: uid, kind: "comment" as const, text: `commented on ${ctxInfo!.key}` })),
    ]);
  }
  return r;
}

export async function toggleWatch(uid: string, itemId: string): Promise<T.Result<{ watching: boolean }>> {
  return guard<{ watching: boolean }>(() => asUser(uid, async (tx) => {
    const del = await tx`delete from watchers where work_item_id = ${itemId} and user_id = ${uid} returning 1`;
    if (del.length) return ok({ watching: false });
    await tx`insert into watchers (work_item_id, user_id) values (${itemId}, ${uid})`;
    return ok({ watching: true });
  }));
}

export async function markNotificationsRead(uid: string, ids?: string[]) {
  return guard(() => asUser(uid, async (tx) => {
    if (ids) await tx`update notifications set read_at = now() where user_id = ${uid} and read_at is null and id = any(${ids}::uuid[])`;
    else await tx`update notifications set read_at = now() where user_id = ${uid} and read_at is null`;
    return ok(undefined);
  }));
}

// ---------------------------------------------------------------- sprints
export async function createSprint(uid: string, boardId: string): Promise<T.Result<T.Sprint>> {
  return guard(() => asUser(uid, async (tx) => {
    const [b] = await tx<{ spaceId: string; key: string }[]>`select b.space_id, s.key from boards b join spaces s on s.id = b.space_id where b.id = ${boardId}`;
    if (!b) return fail("Board not found.");
    if (!canWrite(await spaceRole(tx, b.spaceId))) return fail("You can’t plan sprints in this project.");
    // next_sprint_no isn't writable by members; read the highest number in use instead
    const [{ n }] = await tx<{ n: number }[]>`
      select greatest((select next_sprint_no from boards where id = ${boardId}),
        coalesce((select max((regexp_match(name, ' Sprint (\\d+)$'))[1]::int) + 1 from sprints where board_id = ${boardId}), 1)) as n`;
    const [sp] = await tx<T.Sprint[]>`
      insert into sprints (board_id, name, position) values (${boardId}, ${`${b.key} Sprint ${n}`}, coalesce((select max(position) + 1 from sprints where board_id = ${boardId}), 0))
      returning id, board_id, name, goal, state, start_at, end_at, completed_at, position`;
    return ok(sp);
  }));
}
export async function updateSprint(uid: string, sprintId: string, patch: { name?: string; goal?: string | null }): Promise<T.Result<T.Sprint>> {
  if (patch.name !== undefined && !patch.name.trim()) return fail("Give the sprint a name.");
  return guard(() => asUser(uid, async (tx) => {
    const cols: Record<string, unknown> = {};
    if (patch.name !== undefined) cols.name = patch.name.trim();
    if (patch.goal !== undefined) cols.goal = patch.goal;
    const [sp] = await tx<T.Sprint[]>`update sprints set ${tx(cols)} where id = ${sprintId} returning id, board_id, name, goal, state, start_at, end_at, completed_at, position`;
    return sp ? ok(sp) : fail("You can’t edit this sprint (it may be closed).");
  }));
}
export async function deleteSprint(uid: string, sprintId: string): Promise<T.Result<{ moved: number }>> {
  return guard(() => asUser(uid, async (tx) => {
    const [s] = await tx<{ state: string; spaceId: string }[]>`select s.state, b.space_id from sprints s join boards b on b.id = s.board_id where s.id = ${sprintId}`;
    if (!s) return fail("Sprint not found.");
    if ((await spaceRole(tx, s.spaceId)) !== "admin") return fail("Only project admins can delete sprints.");
    if (s.state !== "future") return fail("Only sprints that haven’t started can be deleted.");
    const moved = await tx`update work_items set sprint_id = null where sprint_id = ${sprintId} returning 1`;
    await tx`delete from sprints where id = ${sprintId}`;
    return ok({ moved: moved.length });
  }));
}
export async function startSprint(uid: string, sprintId: string, input: { name: string; goal: string | null; startAt: string; endAt: string }): Promise<T.Result<T.Sprint>> {
  if (!input.name.trim()) return fail("Give the sprint a name.");
  if (!(Date.parse(input.endAt) > Date.parse(input.startAt))) return fail("The end date must be after the start date.");
  return guard(() => asUser(uid, async (tx) => {
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from work_items where sprint_id = ${sprintId} and deleted_at is null`;
    if (!n) return fail("Add at least one item to the sprint before starting it.");
    await tx`select start_sprint(${sprintId}, ${input.name.trim()}, ${input.goal?.trim() || null}, ${input.startAt}, ${input.endAt})`;
    const [sp] = await tx<T.Sprint[]>`select id, board_id, name, goal, state, start_at, end_at, completed_at, position from sprints where id = ${sprintId}`;
    return ok(sp);
  }));
}
export async function completeSprint(uid: string, sprintId: string, dest: string): Promise<T.Result<{ completed: number; carriedOver: number; destination: string }>> {
  const summary = await getSprintSummary(uid, sprintId);
  if (!summary.ok) return summary;
  if (summary.data.blockers.length) return fail(`Finish or move the open sub-tasks under ${summary.data.blockers.join(", ")} first.`);
  return guard(() => asUser(uid, async (tx) => {
    const [{ r }] = await tx<{ r: { destination: string } }[]>`select complete_sprint(${sprintId}, ${dest}) as r`;
    const destination = r.destination === "backlog" ? "Backlog" : (await tx<{ name: string }[]>`select name from sprints where id = ${r.destination}`)[0]?.name ?? "the next sprint";
    return ok({ completed: summary.data.done, carriedOver: summary.data.open, destination });
  }));
}

/** What the global Create dialog needs: every project this user can add to. */
export async function createTargets(uid: string) {
  const orgs = await listOrgs(uid);
  if (!orgs.length) return [];
  return asUser(uid, async (tx) => {
    const spaces = await tx<{ id: string; key: string; name: string; kind: "scrum" | "kanban"; role: T.SpaceRole; fields: T.SpaceFields }[]>`
      select s.id, s.key, s.name, s.kind, s.fields, space_role(s.id) as role from spaces s where s.org_id = ${orgs[0].id} and s.archived_at is null order by s.name`;
    const out = [];
    for (const sp of spaces.filter((x) => canWrite(x.role))) {
      out.push({
        spaceId: sp.id, key: sp.key, name: sp.name, kind: sp.kind, fields: sp.fields, me: uid,
        types: (await tx<{ id: string; name: string; icon: T.WorkTypeIcon; level: number; defaults: T.TypeDefaults }[]>`select id, name, icon, level, defaults from work_types where space_id = ${sp.id} order by position`).map((t) => ({ ...t, defaults: cleanDefaults(t.defaults) })),
        people: await tx<{ id: string; displayName: string }[]>`select p.id, p.display_name from org_members om join profiles p on p.id = om.user_id where om.org_id = ${orgs[0].id} and om.role <> 'guest' order by p.display_name`,
        sprints: await tx<{ id: string; name: string; state: string }[]>`select s.id, s.name, s.state from sprints s join boards b on b.id = s.board_id where b.space_id = ${sp.id} and s.state <> 'closed' order by s.position`,
        epics: await tx<{ id: string; key: string; summary: string }[]>`
          select w.id, ${sp.key} || '-' || w.number as key, w.summary from work_items w join work_types t on t.id = w.type_id where w.space_id = ${sp.id} and t.level = 1 and w.deleted_at is null order by w.number`,
      });
    }
    return out;
  });
}

// ---------------------------------------------------------------- attachments and links (S10)
async function itemForWrite(tx: Tx, itemId: string) {
  const [it] = await tx<{ id: string; orgId: string; spaceId: string; key: string }[]>`
    select w.id, w.org_id, w.space_id, s.key || '-' || w.number as key from work_items w join spaces s on s.id = w.space_id where w.id = ${itemId} and w.deleted_at is null`;
  if (!it) return { error: "This item no longer exists." as const };
  if (!canWrite(await spaceRole(tx, it.spaceId))) return { error: "You can view this item but not change it." as const };
  return { it };
}

export async function requestAttachmentUpload(uid: string, itemId: string, f: { filename: string; size: number; mime: string }): Promise<T.Result<{ key: string; ticket: string; url: string; method: "PUT"; headers: Record<string, string> }>> {
  if (storage.storageDriver() === "none") return fail("Attachments aren’t set up on this server yet.");
  if (!storage.ALLOWED_TYPES[f.mime]) return fail("That file type isn’t allowed. Use images, PDFs, text, CSV, ZIP or Office files.");
  if (f.size <= 0) return fail("That file is empty.");
  if (f.size > storage.MAX_BYTES) return fail(`Files can be up to ${storage.MAX_BYTES / 1024 / 1024} MB.`);
  return guard(() => asUser(uid, async (tx) => {
    const r = await itemForWrite(tx, itemId);
    if ("error" in r) return fail(r.error!);
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from attachments where work_item_id = ${itemId}`;
    if (n >= 100) return fail("An item can have up to 100 attachments.");
    const [rl] = await tx<{ ok: boolean }[]>`select hit_rate_limit('upload', 60, 3600) as ok`;
    if (!rl.ok) return fail("That’s a lot of uploads in an hour. Try again later.");
    const key = `${r.it.orgId}/${itemId}/${crypto.randomUUID()}-${storage.safeName(f.filename)}`;
    const up = await storage.createUploadUrl(key, f.mime, f.size);
    return ok({ key, ticket: storage.uploadTicket(key, f.mime, f.size, uid), ...up });
  }));
}

export async function confirmAttachment(uid: string, itemId: string, f: { key: string; ticket: string; filename: string; size: number; mime: string }): Promise<T.Result<T.Attachment>> {
  return guard(() => asUser(uid, async (tx) => {
    const r = await itemForWrite(tx, itemId);
    if ("error" in r) return fail(r.error!);
    // the key must be one we issued for this item, and the bytes must really be there
    const tail = f.key.startsWith(`${r.it.orgId}/${itemId}/`) ? f.key.slice(`${r.it.orgId}/${itemId}/`.length) : "";
    if (!/^[0-9a-f-]{36}-[^/]+$/.test(tail)) return fail("That upload doesn’t belong to this item.");
    // type and size must be what the upload was signed for, by the same person
    if (!storage.checkTicket(f.ticket, f.key, f.mime, f.size, uid)) return fail("That upload doesn’t match what was requested. Try again.");
    if (!storage.ALLOWED_TYPES[f.mime]) return fail("That file type isn’t allowed.");
    const size = await storage.storedSize(f.key);
    if (size == null) return fail("The upload didn’t finish. Try again.");
    if (size !== f.size || size > storage.MAX_BYTES) { await storage.removeObjects([f.key]); return fail("The uploaded file doesn’t match what was expected. Try again."); }
    const [a] = await tx<T.Attachment[]>`
      insert into attachments (work_item_id, uploader_id, filename, mime_type, size_bytes, storage_path)
      values (${itemId}, ${uid}, ${storage.displayName(f.filename)}, ${f.mime}, ${size}, ${f.key})
      returning id, filename, mime_type, size_bytes::int as size_bytes, created_at, uploader_id, null as uploader`;
    return ok(a);
  }));
}

/** For the download route: the row, only if this user may read the item (RLS). */
export async function getAttachment(uid: string, id: string) {
  const [a] = await asUser(uid, (tx) => tx<{ filename: string; mimeType: string; storagePath: string }[]>`
    select filename, mime_type, storage_path from attachments where id = ${id}`);
  return a ?? null;
}

export async function deleteAttachment(uid: string, id: string): Promise<T.Result<{ filename: string }>> {
  const r = await guard(() => asUser(uid, async (tx) => {
    const [a] = await tx<{ filename: string; storagePath: string }[]>`delete from attachments where id = ${id} returning filename, storage_path`;
    return a ? ok(a) : fail("Only the person who added a file, or a project admin, can delete it.");
  }));
  if (r.ok) await storage.removeObjects([(r.data as unknown as { storagePath: string }).storagePath]).catch(() => {});
  return r.ok ? ok({ filename: r.data.filename }) : r;
}

export async function addLink(uid: string, sourceId: string, kind: T.LinkKind, targetKey: string): Promise<T.Result<undefined>> {
  const m = targetKey.trim().toUpperCase().match(/^([A-Z][A-Z0-9]{1,9})-(\d{1,9})$/);
  if (!m) return fail("Pick an item, or type its key like WEB-12.");
  return guard(() => asUser(uid, async (tx) => {
    const r = await itemForWrite(tx, sourceId);
    if ("error" in r) return fail(r.error!);
    const [target] = await tx<{ id: string }[]>`
      select w.id from work_items w join spaces s on s.id = w.space_id where s.key = ${m[1]} and w.number = ${Number(m[2])} and w.org_id = ${r.it.orgId} and w.deleted_at is null`;
    if (!target) return fail(`${m[1]}-${m[2]} doesn’t exist, or you can’t see it.`);
    if (target.id === sourceId) return fail("An item can’t be linked to itself.");
    const [dupe] = await tx`select 1 from item_links where kind = ${kind} and ((source_id = ${sourceId} and target_id = ${target.id}) or (source_id = ${target.id} and target_id = ${sourceId}))`;
    if (dupe) return fail("Those two items are already linked that way.");
    await tx`insert into item_links (kind, source_id, target_id, created_by) values (${kind}, ${sourceId}, ${target.id}, ${uid})`;
    return ok(undefined);
  }));
}
export async function removeLink(uid: string, id: string): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    const r = await tx`delete from item_links where id = ${id} returning 1`;
    return r.length ? ok(undefined) : fail("You can’t remove that link.");
  }));
}

// ---------------------------------------------------------------- reports (S16)
export type ReportItem = { id: string; key: string; summary: string; typeIcon: T.WorkTypeIcon; status: string; category: T.StatusCategory; points: number | null; pointsAtStart: number | null; assignee: string | null };
export type SprintReport = {
  ctx: T.SpaceContext;
  sprints: Pick<T.Sprint, "id" | "name" | "state" | "startAt" | "endAt" | "completedAt" | "goal">[];
  sprint: T.Sprint | null;
  completed: ReportItem[]; notCompleted: ReportItem[]; added: ReportItem[]; removed: ReportItem[];
  committedPoints: number; completedPoints: number;
  burndown: { day: string; remaining: number | null; ideal: number }[];
  velocity: { sprintId: string; name: string; committed: number; completed: number }[];
  timeZone: string;
};

/** Local calendar day (yyyy-mm-dd) of an instant in a time zone. */
const dayIn = (iso: string, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

export async function getSprintReport(uid: string, key: string, sprintId?: string): Promise<SprintReport | "not_found" | "forbidden"> {
  const ctx = await getSpaceContext(uid, key);
  if (typeof ctx === "string") return ctx;
  return asUser(uid, async (tx) => {
    const [me] = await tx<{ timeZone: string }[]>`select time_zone from profiles where id = ${uid}`;
    const tz = (() => { try { new Intl.DateTimeFormat("en", { timeZone: me?.timeZone }); return me?.timeZone ?? "UTC"; } catch { return "UTC"; } })();
    const sprints = await tx<T.Sprint[]>`
      select id, board_id, name, goal, state, start_at, end_at, completed_at, position from sprints
      where board_id = ${ctx.board.id} and state <> 'future' order by start_at desc nulls last, position desc`;
    const sprint = (sprintId ? sprints.find((s) => s.id === sprintId) : sprints[0]) ?? null;
    const empty = { ctx, sprints, sprint, completed: [], notCompleted: [], added: [], removed: [], committedPoints: 0, completedPoints: 0, burndown: [], velocity: [], timeZone: tz };
    if (!sprint) return empty;

    const rows = await tx<(ReportItem & { addedAt: string; addedAfterStart: boolean; removedAt: string | null; outcome: string | null; level: number })[]>`
      select w.id, sp.key || '-' || w.number as key, w.summary, wt.icon as type_icon, wt.level, st.name as status, st.category, w.points::float8 as points,
        si.points_at_start::float8 as points_at_start, si.added_at, si.added_after_start, si.removed_at, si.outcome, a.display_name as assignee
      from sprint_items si join work_items w on w.id = si.work_item_id join spaces sp on sp.id = w.space_id
      join work_types wt on wt.id = w.type_id join statuses st on st.id = w.status_id left join profiles a on a.id = w.assignee_id
      where si.sprint_id = ${sprint.id} and w.deleted_at is null and wt.level = 0 order by w.number`;
    const done = (r: (typeof rows)[number]) => (sprint.state === "closed" ? r.outcome === "completed" : r.category === "done");
    const inScope = rows.filter((r) => !r.removedAt || r.outcome === "carried_over" || r.outcome === "completed");
    const report = {
      completed: inScope.filter(done),
      notCompleted: inScope.filter((r) => !done(r)),
      added: rows.filter((r) => r.addedAfterStart),
      removed: rows.filter((r) => r.removedAt && r.outcome === "removed"),
    };
    const pts = (r: { points: number | null; pointsAtStart: number | null }) => r.points ?? r.pointsAtStart ?? 0;
    const committedPoints = rows.filter((r) => !r.addedAfterStart).reduce((a, r) => a + (r.pointsAtStart ?? r.points ?? 0), 0);
    const completedPoints = report.completed.reduce((a, r) => a + pts(r), 0);

    // burndown: replay status and points changes day by day (in the viewer's time zone)
    const burndown: SprintReport["burndown"] = [];
    if (sprint.startAt && sprint.endAt) {
      const ids = rows.map((r) => r.id);
      const events = ids.length ? await tx<{ workItemId: string; field: string; to: string | null; createdAt: string }[]>`
        select work_item_id, field, to_value as to, created_at from item_events
        where work_item_id = any(${ids}::uuid[]) and field in ('status', 'points', 'created') order by created_at, id` : [];
      const doneStatuses = new Set(ctx.statuses.filter((s) => s.category === "done").map((s) => s.id));
      const last = sprint.completedAt ?? sprint.endAt;
      const days: string[] = [];
      for (let t = Date.parse(sprint.startAt); t <= Date.parse(sprint.endAt) + 864e5 - 1; t += 864e5) { const d = dayIn(new Date(t).toISOString(), tz); if (!days.includes(d)) days.push(d); }
      const today = dayIn(new Date().toISOString(), tz), lastDay = dayIn(last, tz);
      const n = days.length;
      days.forEach((day, i) => {
        const ideal = Math.round(committedPoints * (1 - i / Math.max(1, n - 1)) * 10) / 10;
        if (day > today || (sprint.state === "closed" && day > lastDay)) { burndown.push({ day, remaining: null, ideal }); return; }
        let remaining = 0;
        for (const r of rows) {
          if (dayIn(r.addedAt, tz) > day) continue;
          if (r.removedAt && dayIn(r.removedAt, tz) <= day && r.outcome === "removed") continue;
          let isDone = false; let p: number | null = r.pointsAtStart ?? r.points;
          for (const e of events) {
            if (e.workItemId !== r.id || dayIn(e.createdAt, tz) > day) continue;
            if (e.field === "status" && e.to) isDone = doneStatuses.has(e.to) || ctx.statuses.find((s) => s.name === e.to)?.category === "done";
            if (e.field === "points") p = e.to == null ? null : Number(e.to);
          }
          if (!isDone) remaining += p ?? 0;
        }
        burndown.push({ day, remaining: Math.round(remaining * 10) / 10, ideal });
      });
    }

    // velocity: the last 7 finished sprints, oldest first
    const vel = await tx<{ sprintId: string; name: string; committed: number; completed: number }[]>`
      select s.id as sprint_id, s.name,
        coalesce(sum(coalesce(si.points_at_start, w.points)) filter (where not si.added_after_start), 0)::float8 as committed,
        coalesce(sum(w.points) filter (where si.outcome = 'completed'), 0)::float8 as completed
      from sprints s left join sprint_items si on si.sprint_id = s.id
      left join work_items w on w.id = si.work_item_id and w.deleted_at is null and w.type_id in (select id from work_types where level = 0)
      where s.board_id = ${ctx.board.id} and s.state = 'closed' group by s.id order by s.completed_at desc limit 7`;
    const strip = ({ addedAt, addedAfterStart, removedAt, outcome, level, ...r }: (typeof rows)[number]) => { void addedAt; void addedAfterStart; void removedAt; void outcome; void level; return r; };
    return {
      ctx, sprints, sprint, timeZone: tz, committedPoints, completedPoints, burndown, velocity: vel.reverse(),
      completed: report.completed.map(strip), notCompleted: report.notCompleted.map(strip), added: report.added.map(strip), removed: report.removed.map(strip),
    };
  });
}

// ---------------------------------------------------------------- saved filters
export type SavedFilter = { id: string; name: string; query: string; shared: boolean; mine: boolean; ownerName: string };
export async function listSavedFilters(uid: string): Promise<SavedFilter[]> {
  const orgs = await listOrgs(uid);
  if (!orgs.length) return [];
  return asUser(uid, (tx) => tx<SavedFilter[]>`
    select f.id, f.name, f.query, f.shared, f.owner_id = ${uid} as mine, coalesce(p.display_name, 'Former member') as owner_name
    from saved_filters f left join profiles p on p.id = f.owner_id
    where f.org_id = ${orgs[0].id} order by (f.owner_id = ${uid}) desc, lower(f.name)`);
}
export async function saveFilter(uid: string, input: { name: string; query: string; shared: boolean }): Promise<T.Result<SavedFilter>> {
  const orgs = await listOrgs(uid);
  if (!orgs.length) return fail("Join a team first.");
  const check = await search(uid, input.query);
  if (!check.ok) return fail(`That search has a problem: ${check.error}`);
  return guard(() => asUser(uid, async (tx) => {
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from saved_filters where owner_id = ${uid}`;
    if (n >= 100) return fail("You have 100 saved filters. Delete some first.");
    const [dupe] = await tx`select 1 from saved_filters where owner_id = ${uid} and lower(name) = lower(${input.name.trim()})`;
    if (dupe) return fail("You already have a filter with that name.");
    const [f] = await tx<SavedFilter[]>`
      insert into saved_filters (org_id, owner_id, name, query, shared) values (${orgs[0].id}, ${uid}, ${input.name.trim()}, ${input.query.trim()}, ${input.shared})
      returning id, name, query, shared, true as mine, '' as owner_name`;
    return ok(f);
  }));
}
export async function deleteFilter(uid: string, id: string): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    // RLS: your own filters, or (team owners and admins) any filter shared with the team
    const r = await tx`delete from saved_filters where id = ${id} returning 1`;
    return r.length ? ok(undefined) : fail("Only the person who saved a filter, or a team admin for shared ones, can delete it.");
  }));
}

// ---------------------------------------------------------------- roles (S19 project settings, People)
export type SpacePerson = T.User & { orgRole: T.OrgRole; spaceRole: T.SpaceRole | null; source: "team" | "space" | "open" | "none" };
export async function getSpaceSettings(uid: string, key: string) {
  const ctx = await getSpaceContext(uid, key);
  if (typeof ctx === "string") return ctx;
  return asUser(uid, async (tx) => {
    const people = await tx<SpacePerson[]>`
      select p.id, p.display_name, coalesce(p.email, '') as email, p.avatar_url, p.time_zone, om.role as org_role,
        case when om.role in ('owner','admin') then 'admin' when sm.role is not null then sm.role
             when ${ctx.space.access} = 'open' and om.role = 'member' then 'member' end as space_role,
        case when om.role in ('owner','admin') then 'team' when sm.role is not null then 'space'
             when ${ctx.space.access} = 'open' and om.role = 'member' then 'open' else 'none' end as source
      from org_members om join profiles p on p.id = om.user_id
      left join space_members sm on sm.space_id = ${ctx.space.id} and sm.user_id = om.user_id
      where om.org_id = ${ctx.space.orgId} order by p.display_name`;
    return { ctx, people };
  });
}

/** Optional fields and card fields (space admins). Turning a field off hides it; values are kept. */
export async function updateSpaceFields(uid: string, spaceId: string, p: { fields?: Partial<T.SpaceFields>; cardFields?: T.CardField[] }): Promise<T.Result<undefined>> {
  if (p.cardFields && (new Set(p.cardFields).size !== p.cardFields.length || p.cardFields.some((f) => !CARD_FIELDS.includes(f)))) return fail("Pick card fields from the list.");
  return guard(() => asUser(uid, async (tx) => {
    if ((await spaceRole(tx, spaceId)) !== "admin") return fail("Only project admins can change project settings.");
    if (p.fields) {
      const patch = Object.fromEntries(Object.entries(p.fields).filter(([k, v]) => ["points", "labels", "dueDate"].includes(k) && typeof v === "boolean"));
      await tx`update spaces set fields = fields || ${tx.json(patch)} where id = ${spaceId}`;
    }
    if (p.cardFields) {
      // keep the order the cards use, whatever order they were picked in
      const ordered = CARD_FIELDS.filter((f) => p.cardFields!.includes(f));
      await tx`update spaces set card_fields = ${ordered}::text[] where id = ${spaceId}`;
    }
    return ok(undefined);
  }));
}

/** Keep only well-formed defaults (BUG-019): stored values are never trusted to have the right shape. */
export function cleanDefaults(raw: unknown): T.TypeDefaults {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, out: T.TypeDefaults = {};
  if (d.assignee === "creator" || (typeof d.assignee === "string" && /^[0-9a-f-]{36}$/.test(d.assignee))) out.assignee = d.assignee;
  if (typeof d.priority === "number" && [1, 2, 3, 4, 5].includes(d.priority)) out.priority = d.priority as T.TypeDefaults["priority"];
  if (Array.isArray(d.labels) && d.labels.length <= 10 && d.labels.every((l) => typeof l === "string" && l.length > 0 && l.length <= 40 && !/\s/.test(l))) out.labels = d.labels as string[];
  if (typeof d.points === "number" && Number.isFinite(d.points) && d.points >= 0 && d.points <= 100) out.points = d.points;
  if (typeof d.description === "string" && d.description.trim() && d.description.length <= 2000) out.description = d.description;
  return out;
}

/** What new items of a type start with (space admins). */
export async function setTypeDefaults(uid: string, typeId: string, d: T.TypeDefaults): Promise<T.Result<T.TypeDefaults>> {
  const clean: T.TypeDefaults = {};
  if (d.assignee !== undefined && d.assignee !== null) {
    if (d.assignee !== "creator" && !/^[0-9a-f-]{36}$/.test(d.assignee)) return fail("Pick an assignee from the list.");
    clean.assignee = d.assignee;
  }
  if (d.priority !== undefined) { if (![1, 2, 3, 4, 5].includes(d.priority)) return fail("Pick a priority from the list."); clean.priority = d.priority; }
  if (d.labels !== undefined) {
    const labels = [...new Set(d.labels.map((l) => l.trim()).filter(Boolean))];
    if (labels.length > 10 || labels.some((l) => l.length > 40 || /\s/.test(l))) return fail("Up to 10 labels, each one word of 40 characters or fewer.");
    if (labels.length) clean.labels = labels;
  }
  if (d.points !== undefined && d.points !== null) { if (!Number.isFinite(d.points) || d.points < 0 || d.points > 100) return fail("Points must be a number from 0 to 100."); clean.points = d.points; }
  if (d.description !== undefined && d.description.trim()) { if (d.description.length > 2000) return fail("Description templates are limited to 2,000 characters."); clean.description = d.description; }
  return guard(() => asUser(uid, async (tx) => {
    const [t] = await tx<{ spaceId: string }[]>`select space_id from work_types where id = ${typeId}`;
    if (!t) return fail("That work type no longer exists.");
    if ((await spaceRole(tx, t.spaceId)) !== "admin") return fail("Only project admins can change project settings.");
    if (clean.assignee && clean.assignee !== "creator") {
      const [r] = await tx<{ role: T.SpaceRole | null }[]>`select space_role_of(${t.spaceId}, ${clean.assignee}) as role`;
      if (!canWrite(r?.role ?? null)) return fail("The default assignee has to be able to work in this project.");
    }
    await tx`update work_types set defaults = ${tx.json(clean as postgres.JSONValue)} where id = ${typeId}`;
    return ok(clean);
  }));
}

export async function updateSpace(uid: string, spaceId: string, p: { name?: string; access?: "open" | "private"; leadId?: string | null }): Promise<T.Result<undefined>> {
  if (p.name !== undefined && !p.name.trim()) return fail("Give the project a name.");
  return guard(() => asUser(uid, async (tx) => {
    if ((await spaceRole(tx, spaceId)) !== "admin") return fail("Only project admins can change project settings.");
    const cols: Record<string, unknown> = {};
    if (p.name !== undefined) cols.name = p.name.trim();
    if (p.access !== undefined) cols.access = p.access;
    if (p.leadId !== undefined) cols.lead_id = p.leadId;
    if (Object.keys(cols).length) await tx`update spaces set ${tx(cols)} where id = ${spaceId}`;
    return ok(undefined);
  }));
}

/** Explicit space role. Team owners and admins are always space admins, so their role here can't change. */
export async function setSpaceRole(uid: string, spaceId: string, userId: string, role: T.SpaceRole | null): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    if ((await spaceRole(tx, spaceId)) !== "admin") return fail("Only project admins can change who has access.");
    const [om] = await tx<{ role: T.OrgRole }[]>`select om.role from org_members om join spaces s on s.org_id = om.org_id where s.id = ${spaceId} and om.user_id = ${userId}`;
    if (!om) return fail("That person isn’t in this team.");
    if (om.role === "owner" || om.role === "admin") return fail("Team owners and admins are admins of every project. Change their team role on the People page.");
    if (role === null) await tx`delete from space_members where space_id = ${spaceId} and user_id = ${userId}`;
    else await tx`insert into space_members (space_id, user_id, role) values (${spaceId}, ${userId}, ${role}) on conflict (space_id, user_id) do update set role = excluded.role`;
    return ok(undefined);
  }));
}

export async function setOrgRole(uid: string, orgId: string, userId: string, role: T.OrgRole): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    const [me] = await tx<{ role: T.OrgRole | null }[]>`select org_role(${orgId}) as role`;
    const [them] = await tx<{ role: T.OrgRole }[]>`select role from org_members where org_id = ${orgId} and user_id = ${userId}`;
    if (!me.role || (me.role !== "owner" && me.role !== "admin")) return fail("Only team admins can change roles.");
    if (!them) return fail("That person isn’t in this team.");
    if (them.role === role) return ok(undefined);
    if (role === "owner") {
      if (me.role !== "owner") return fail("Only an owner can make someone an owner.");
      await tx`select transfer_ownership(${orgId}, ${userId}, true)`;
      return ok(undefined);
    }
    if (them.role === "owner" && me.role !== "owner") return fail("Only an owner can change another owner’s role.");
    const r = await tx`update org_members set role = ${role} where org_id = ${orgId} and user_id = ${userId} returning 1`;
    return r.length ? ok(undefined) : fail("You can’t change that person’s role.");
  }));
}

export async function removeOrgMember(uid: string, orgId: string, userId: string): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    const [them] = await tx<{ role: T.OrgRole }[]>`select role from org_members where org_id = ${orgId} and user_id = ${userId}`;
    if (!them) return fail("That person isn’t in this team.");
    const r = await tx`delete from org_members where org_id = ${orgId} and user_id = ${userId} returning 1`;
    return r.length ? ok(undefined) : fail(them.role === "owner" ? "Only an owner can remove another owner." : "Only team admins can remove people.");
  }));
}

export async function revokeInvite(uid: string, inviteId: string): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    const r = await tx`delete from invites where id = ${inviteId} and accepted_at is null returning 1`;
    return r.length ? ok(undefined) : fail("That invite is already gone, or you can’t change it.");
  }));
}

// ---------------------------------------------------------------- account
export async function updateProfile(uid: string, p: { displayName: string; timeZone: string; emailNotifications: boolean }): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    await tx`update profiles set display_name = ${p.displayName}, time_zone = ${p.timeZone}, email_notifications = ${p.emailNotifications} where id = ${uid}`;
    return ok(undefined);
  }));
}
export async function getProfileSettings(uid: string) {
  const [r] = await asUser(uid, (tx) => tx<{ displayName: string; email: string; timeZone: string; emailNotifications: boolean }[]>`
    select display_name, coalesce(email, '') as email, time_zone, email_notifications from profiles where id = ${uid}`);
  return r ?? null;
}
export async function setEmailNotifications(userId: string, on: boolean) {
  await asService((tx) => tx`update profiles set email_notifications = ${on} where id = ${userId}`);
}
/** Deletes everything that is only this person's. Blocks if they'd leave a team without an owner. */
export async function prepareAccountDeletion(uid: string): Promise<T.Result<{ deletedOrgs: number }>> {
  return guard(() => asService(async (tx) => {
    const owned = await tx<{ orgId: string; name: string; members: number; owners: number }[]>`
      select o.id as org_id, o.name,
        (select count(*) from org_members m where m.org_id = o.id)::int as members,
        (select count(*) from org_members m where m.org_id = o.id and m.role = 'owner')::int as owners
      from orgs o join org_members om on om.org_id = o.id and om.user_id = ${uid} and om.role = 'owner'`;
    const blocking = owned.filter((o) => o.owners === 1 && o.members > 1);
    if (blocking.length) return fail(`You're the only owner of ${blocking.map((b) => b.name).join(", ")}. Make someone else an owner first, or remove the other members.`);
    const solo = owned.filter((o) => o.members === 1);
    for (const o of solo) await tx`delete from orgs where id = ${o.orgId}`;
    return ok({ deletedOrgs: solo.length });
  }));
}
/** Local/dev only: remove the auth user directly (hosted projects use the Supabase admin API). */
export async function deleteAuthUserLocally(uid: string) {
  await asService((tx) => tx`delete from auth.users where id = ${uid}`);
}


// ---------------------------------------------------------------- summary (S03b), timeline (S14)
export type ActivityEntry = { id: number; field: string; to: string | null; createdAt: string; actor: string | null; itemKey: string; summary: string };
export async function getSummary(uid: string, key: string) {
  const v = await listItems(uid, key);
  if (typeof v === "string") return v;
  const activity = await asUser(uid, (tx) => tx<ActivityEntry[]>`
    select e.id::int as id, e.field, case when e.field = 'status' then coalesce(st.name, '(removed)') end as to, e.created_at, a.display_name as actor,
      s.key || '-' || w.number as item_key, w.summary
    from item_events e join work_items w on w.id = e.work_item_id and w.deleted_at is null join spaces s on s.id = w.space_id
    left join profiles a on a.id = e.actor_id left join statuses st on e.field = 'status' and st.id::text = e.to_value
    where w.space_id = ${v.ctx.space.id} order by e.created_at desc, e.id desc limit 12`);
  return { ...v, activity };
}

export type EpicLink = { id: string; sourceId: string; targetId: string };
/** Epics with their dates, and which epic blocks which. */
export async function getTimeline(uid: string, key: string) {
  const ctx = await getSpaceContext(uid, key);
  if (typeof ctx === "string") return ctx;
  return asUser(uid, async (tx) => {
    const epics = await items(tx, tx`wi.space_id = ${ctx.space.id} and wt.level = 1`);
    const ids = epics.map((e) => e.id);
    const links = await tx<EpicLink[]>`
      select id, source_id, target_id from item_links where kind = 'blocks' and source_id = any(${ids}::uuid[]) and target_id = any(${ids}::uuid[])`;
    return { ctx, epics, links };
  });
}

// ---------------------------------------------------------------- workflow (S18) and board settings (S17), project admins only
const NOT_ADMIN = "Only project admins can change project settings.";
const MAX_STATUSES = 30, MAX_COLUMNS = 20;
const sameSet = (a: string[], b: string[]) => a.length === b.length && new Set(a).size === a.length && a.every((x) => b.includes(x));

export async function getWorkflow(uid: string, key: string) {
  const ctx = await getSpaceContext(uid, key);
  if (typeof ctx === "string") return ctx;
  const rows = await asUser(uid, (tx) => tx<{ statusId: string; n: number }[]>`
    select status_id, count(*)::int as n from work_items where space_id = ${ctx.space.id} and deleted_at is null group by status_id`);
  return { ctx, counts: Object.fromEntries(rows.map((r) => [r.statusId, r.n])) as Record<string, number> };
}

async function insertPairs(tx: Tx, spaceId: string, pairs: [string, string][]) {
  if (!pairs.length) return;
  await tx`insert into transitions (space_id, from_status_id, to_status_id)
    select ${spaceId}, x.f, x.t from unnest(${pairs.map((p) => p[0])}::uuid[], ${pairs.map((p) => p[1])}::uuid[]) as x(f, t) on conflict do nothing`;
}

export async function addStatus(uid: string, spaceId: string, input: { name: string; category: T.StatusCategory }): Promise<T.Result<{ column: string | null }>> {
  const name = input.name.trim();
  if (!name) return fail("Name the status.");
  return guard(() => asUser(uid, async (tx) => {
    if ((await spaceRole(tx, spaceId)) !== "admin") return fail(NOT_ADMIN);
    const list = await tx<T.Status[]>`select id, name, category, position from statuses where space_id = ${spaceId} order by position`;
    if (list.length >= MAX_STATUSES) return fail(`A project can have up to ${MAX_STATUSES} statuses.`);
    if (list.some((s) => s.name.toLowerCase() === name.toLowerCase())) return fail("This project already has a status with that name.");
    const [{ id }] = await tx<{ id: string }[]>`insert into statuses (space_id, name, category, position) values (${spaceId}, ${name}, ${input.category}, ${list.length}) returning id`;
    // sits after the last status of its kind
    const at = list.findLastIndex((s) => s.category === input.category);
    const order = list.map((s) => s.id); order.splice(at < 0 ? order.length : at + 1, 0, id);
    for (const [i, x] of order.entries()) await tx`update statuses set position = ${i} where id = ${x}`;
    // show it on the board straight away, next to statuses of the same kind
    const [col] = await tx<{ id: string; boardId: string; name: string }[]>`
      select c.id, c.board_id, c.name from board_columns c join boards b on b.id = c.board_id join column_statuses cs on cs.column_id = c.id join statuses s on s.id = cs.status_id
      where b.space_id = ${spaceId} and s.category = ${input.category} order by c.position desc limit 1`;
    if (col) await tx`insert into column_statuses (board_id, column_id, status_id) values (${col.boardId}, ${col.id}, ${id})`;
    // with restricted moves a new status would be unreachable, so it starts open both ways
    const [sp] = await tx<{ enforceTransitions: boolean }[]>`select enforce_transitions from spaces where id = ${spaceId}`;
    if (sp.enforceTransitions) await insertPairs(tx, spaceId, list.flatMap((s): [string, string][] => [[s.id, id], [id, s.id]]));
    return ok({ column: col?.name ?? null });
  }));
}

/** A project always needs somewhere to start work and somewhere to finish it. */
function missingKind(rest: { category: T.StatusCategory }[]) {
  if (!rest.some((s) => s.category === "done")) return "Keep at least one status in the Done group, so work can be finished.";
  if (!rest.some((s) => s.category !== "done")) return "Keep at least one status that isn’t done, so work can be started.";
  return null;
}

export async function updateStatus(uid: string, statusId: string, patch: { name?: string; category?: T.StatusCategory }): Promise<T.Result<undefined>> {
  const name = patch.name?.trim();
  if (patch.name !== undefined && !name) return fail("Name the status.");
  return guard(() => asServiceFor(uid, async (tx) => {
    const [st] = await tx<T.Status[]>`select id, space_id, name, category from statuses where id = ${statusId}`;
    if (!st) return fail("That status no longer exists.");
    if ((await spaceRole(tx, st.spaceId)) !== "admin") return fail(NOT_ADMIN);
    await tx`select 1 from spaces where id = ${st.spaceId} for update`; // one workflow change at a time
    const others = await tx<T.Status[]>`select id, name, category from statuses where space_id = ${st.spaceId} and id <> ${statusId}`;
    if (name) {
      if (others.some((s) => s.name.toLowerCase() === name.toLowerCase())) return fail("This project already has a status with that name.");
      await tx`update statuses set name = ${name} where id = ${statusId}`;
    }
    if (patch.category && patch.category !== st.category) {
      const missing = missingKind([...others, { category: patch.category }]);
      if (missing) return fail(missing);
      await tx`update statuses set category = ${patch.category} where id = ${statusId}`;
      // the item trigger works out "resolved" from the category, so let it run again
      await tx`update work_items set status_id = status_id where status_id = ${statusId}`;
    }
    return ok(undefined);
  }));
}

/** Items in the status move to another one first. Runs as service so items in the bin move too; the role is checked here. */
export async function deleteStatus(uid: string, statusId: string, moveTo: string | null): Promise<T.Result<{ moved: number }>> {
  return guard(() => asServiceFor(uid, async (tx) => {
    const [st] = await tx<T.Status[]>`select id, space_id, name, category from statuses where id = ${statusId}`;
    if (!st) return fail("That status no longer exists.");
    if ((await spaceRole(tx, st.spaceId)) !== "admin") return fail(NOT_ADMIN);
    const [sp] = await tx<{ enforceTransitions: boolean }[]>`select enforce_transitions from spaces where id = ${st.spaceId} for update`;
    const others = await tx<T.Status[]>`select id, name, category from statuses where space_id = ${st.spaceId} and id <> ${statusId} order by position`;
    const missing = missingKind(others);
    if (missing) return fail(missing);
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from work_items where status_id = ${statusId} and deleted_at is null`;
    if (n && !moveTo) return fail("Pick a status for the items that are in this one.");
    const target = moveTo ? others.find((s) => s.id === moveTo) : others.find((s) => s.category === st.category) ?? others[0];
    if (!target) return fail("Pick another status from this project.");
    // this move is the admin's decision, not a normal step, so the allowed-moves rules don't apply to it
    if (sp.enforceTransitions) await tx`update spaces set enforce_transitions = false where id = ${st.spaceId}`;
    await tx`update work_items set status_id = ${target.id} where status_id = ${statusId}`;
    if (sp.enforceTransitions) await tx`update spaces set enforce_transitions = true where id = ${st.spaceId}`;
    await tx`delete from statuses where id = ${statusId}`;
    return ok({ moved: n });
  }));
}

export async function reorderStatuses(uid: string, spaceId: string, ids: string[]): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    if ((await spaceRole(tx, spaceId)) !== "admin") return fail(NOT_ADMIN);
    const have = (await tx<{ id: string }[]>`select id from statuses where space_id = ${spaceId}`).map((s) => s.id);
    if (!sameSet(ids, have)) return fail("The statuses changed while you were editing. Try again.");
    for (const [i, x] of ids.entries()) await tx`update statuses set position = ${i} where id = ${x}`;
    return ok(undefined);
  }));
}

/** Replaces the whole set of allowed moves. */
export async function saveTransitions(uid: string, spaceId: string, enforce: boolean, pairs: [string, string][]): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    if ((await spaceRole(tx, spaceId)) !== "admin") return fail(NOT_ADMIN);
    const have = new Set((await tx<{ id: string }[]>`select id from statuses where space_id = ${spaceId}`).map((s) => s.id));
    if (pairs.some(([a, b]) => a === b || !have.has(a) || !have.has(b))) return fail("The statuses changed while you were editing. Reload and try again.");
    if (enforce && !pairs.length) return fail("Allow at least one move, or turn the restriction off.");
    await tx`update spaces set enforce_transitions = ${enforce} where id = ${spaceId}`;
    if (enforce) {
      await tx`delete from transitions where space_id = ${spaceId}`;
      await insertPairs(tx, spaceId, pairs);
    }
    return ok(undefined);
  }));
}

async function columnSpace(tx: Tx, columnId: string) {
  const [c] = await tx<{ id: string; boardId: string; spaceId: string }[]>`select c.id, c.board_id, b.space_id from board_columns c join boards b on b.id = c.board_id where c.id = ${columnId}`;
  return c;
}
const boardOf = async (tx: Tx, spaceId: string) => (await tx<{ id: string }[]>`select id from boards where space_id = ${spaceId} order by created_at limit 1`)[0]?.id;

export async function addColumn(uid: string, spaceId: string, name: string): Promise<T.Result<undefined>> {
  if (!name.trim()) return fail("Name the column.");
  return guard(() => asUser(uid, async (tx) => {
    if ((await spaceRole(tx, spaceId)) !== "admin") return fail(NOT_ADMIN);
    const board = await boardOf(tx, spaceId);
    const [{ n, next }] = await tx<{ n: number; next: number }[]>`select count(*)::int as n, coalesce(max(position) + 1, 0)::int as next from board_columns where board_id = ${board}`;
    if (n >= MAX_COLUMNS) return fail(`A board can have up to ${MAX_COLUMNS} columns.`);
    await tx`insert into board_columns (board_id, name, position) values (${board}, ${name.trim()}, ${next})`;
    return ok(undefined);
  }));
}
export async function updateColumn(uid: string, columnId: string, patch: { name?: string; wipMax?: number | null }): Promise<T.Result<undefined>> {
  if (patch.name !== undefined && !patch.name.trim()) return fail("Name the column.");
  return guard(() => asUser(uid, async (tx) => {
    const c = await columnSpace(tx, columnId);
    if (!c) return fail("That column no longer exists.");
    if ((await spaceRole(tx, c.spaceId)) !== "admin") return fail(NOT_ADMIN);
    if (patch.name !== undefined) await tx`update board_columns set name = ${patch.name.trim()} where id = ${columnId}`;
    if (patch.wipMax !== undefined) await tx`update board_columns set wip_max = ${patch.wipMax} where id = ${columnId}`;
    return ok(undefined);
  }));
}
export async function reorderColumns(uid: string, spaceId: string, ids: string[]): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    if ((await spaceRole(tx, spaceId)) !== "admin") return fail(NOT_ADMIN);
    const board = await boardOf(tx, spaceId);
    const have = (await tx<{ id: string }[]>`select id from board_columns where board_id = ${board}`).map((c) => c.id);
    if (!sameSet(ids, have)) return fail("The columns changed while you were editing. Try again.");
    for (const [i, x] of ids.entries()) await tx`update board_columns set position = ${i} where id = ${x}`;
    return ok(undefined);
  }));
}
export async function deleteColumn(uid: string, columnId: string): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    const c = await columnSpace(tx, columnId);
    if (!c) return fail("That column no longer exists.");
    if ((await spaceRole(tx, c.spaceId)) !== "admin") return fail(NOT_ADMIN);
    if ((await tx`select 1 from column_statuses where column_id = ${columnId} limit 1`).length) return fail("Move its statuses to another column first, so no work disappears from the board.");
    if ((await tx`select 1 from board_columns where board_id = ${c.boardId} and id <> ${columnId} limit 1`).length === 0) return fail("A board needs at least one column.");
    await tx`delete from board_columns where id = ${columnId}`;
    return ok(undefined);
  }));
}
/** null takes the status off the board. */
export async function setStatusColumn(uid: string, statusId: string, columnId: string | null): Promise<T.Result<undefined>> {
  return guard(() => asUser(uid, async (tx) => {
    const [st] = await tx<{ spaceId: string }[]>`select space_id from statuses where id = ${statusId}`;
    if (!st) return fail("That status no longer exists.");
    if ((await spaceRole(tx, st.spaceId)) !== "admin") return fail(NOT_ADMIN);
    const board = await boardOf(tx, st.spaceId);
    if (columnId === null) { await tx`delete from column_statuses where board_id = ${board} and status_id = ${statusId}`; return ok(undefined); }
    const c = await columnSpace(tx, columnId);
    if (!c || c.boardId !== board) return fail("Pick a column from this board.");
    await tx`insert into column_statuses (board_id, column_id, status_id) values (${board}, ${columnId}, ${statusId})
      on conflict (board_id, status_id) do update set column_id = excluded.column_id`;
    return ok(undefined);
  }));
}
