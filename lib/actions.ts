"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import * as data from "@/lib/data";
import type { Result } from "@/lib/data/types";
import { currentUserId } from "@/lib/session";
import { inviteEmail, sendEmail } from "@/lib/email";

// Every action: check the session, validate input with zod, call the data layer (which runs under RLS).
// The client refreshes the router on success (lib/client-actions.ts): server-side refresh() returned a stale tree here.
async function uid() {
  const id = await currentUserId();
  if (!id) throw new Error("Your session ended. Sign in again.");
  return id;
}
function parse<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> | Result<never> {
  const r = schema.safeParse(input);
  return r.success ? r.data : { ok: false, error: r.error.issues[0]?.message ?? "Check the form and try again." };
}
const isErr = (x: unknown): x is Result<never> => typeof x === "object" && x !== null && "ok" in x && (x as { ok: boolean }).ok === false;
async function run<R extends Result<unknown>>(fn: (u: string) => Promise<R>): Promise<R | Result<never>> {
  try {
    return await fn(await uid());
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "That didn’t go through. Try once more." };
  }
}

const id = z.string().uuid();
const nullableId = id.nullable();

/** Sends invite emails; failures are reported, not thrown, so the invites still exist and can be resent. */
async function sendInvites(u: string, orgId: string, tokens: { email: string; token: string }[]) {
  if (!tokens.length) return [];
  const [me, orgs] = await Promise.all([data.getUser(u), data.listOrgs(u)]);
  const orgName = orgs.find((o) => o.id === orgId)?.name ?? "your team";
  const failed: string[] = [];
  for (const t of tokens) {
    try { await sendEmail(inviteEmail({ to: t.email, orgName, inviterName: me?.displayName ?? "A teammate", token: t.token })); }
    catch { failed.push(t.email); }
  }
  return failed;
}

// ---------------- onboarding / tenancy
export async function onboard(input: { orgName: string; spaceName: string; key: string; kind: "scrum" | "kanban"; invites: string }) {
  const p = parse(z.object({
    orgName: z.string().trim().min(1, "Name your team.").max(80),
    spaceName: z.string().trim().min(1, "Name your first project.").max(80),
    key: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9]{1,9}$/, "Keys are 2–10 letters or digits and start with a letter."),
    kind: z.enum(["scrum", "kanban"]),
    invites: z.string().max(2000),
  }), input);
  if (isErr(p)) return p;
  const u = await uid();
  const org = await data.createOrg(u, p.orgName);
  if (!org.ok) return org;
  const sp = await data.createSpace(u, org.data.id, { key: p.key, name: p.spaceName, kind: p.kind });
  if (!sp.ok) return sp;
  const emails = p.invites.split(/[\s,;]+/).filter(Boolean);
  const inv = emails.length ? await data.inviteMembers(u, org.data.id, emails) : null;
  if (inv?.ok) await sendInvites(u, org.data.id, inv.data.tokens);
  redirect(`/s/${sp.data.key}/${p.kind === "scrum" ? "backlog" : "board"}${inv?.ok && inv.data.skipped.length ? `?skipped=${encodeURIComponent(inv.data.skipped.join("; "))}` : ""}`);
}
export async function checkKey(orgId: string, key: string) {
  return run((u) => data.keyAvailable(u, orgId, key));
}
export async function createSpace(input: { orgId: string; key: string; name: string; kind: "scrum" | "kanban" }) {
  const p = parse(z.object({ orgId: id, key: z.string(), name: z.string().trim().min(1, "Name the project.").max(80, "Project names are limited to 80 characters."), kind: z.enum(["scrum", "kanban"]) }), input);
  if (isErr(p)) return p;
  return run((u) => data.createSpace(u, p.orgId, p));
}
export async function inviteMembers(orgId: string, emails: string) {
  return run(async (u) => {
    const r = await data.inviteMembers(u, orgId, emails.split(/[\s,;]+/).filter(Boolean));
    if (!r.ok) return r;
    const failed = await sendInvites(u, orgId, r.data.tokens);
    // tokens never leave the server
    return { ok: true as const, data: { invited: r.data.invited, skipped: r.data.skipped, emailFailed: failed } };
  });
}

// ---------------- work items
const createSchema = z.object({
  spaceId: id, typeId: id.optional(), summary: z.string().trim().min(1, "Write a summary.").max(255, "Summaries are limited to 255 characters."),
  description: z.string().max(20000).optional(), statusId: id.optional(), parentId: nullableId.optional(), sprintId: nullableId.optional(),
  assigneeId: nullableId.optional(), priority: z.number().int().min(1).max(5).optional(), points: z.number().min(0).max(100).nullable().optional(),
  labels: z.array(z.string().max(40)).max(20).optional(), dueDate: z.string().nullable().optional(), afterId: nullableId.optional(), position: z.enum(["top", "bottom"]).optional(),
});
export async function createWorkItem(input: z.input<typeof createSchema>) {
  const p = parse(createSchema, input);
  if (isErr(p)) return p;
  return run((u) => data.createWorkItem(u, p as data.CreateInput));
}
const patchSchema = z.object({
  summary: z.string().max(255).optional(), description: z.string().max(20000).optional(), statusId: id.optional(), typeId: id.optional(),
  parentId: nullableId.optional(), sprintId: nullableId.optional(), assigneeId: nullableId.optional(), priority: z.number().int().min(1).max(5).optional(),
  points: z.number({ message: "Points must be a number." }).min(0, "Points can't be negative.").max(100, "Points must be 100 or less.").nullable().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31.").nullable().optional(), dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31.").nullable().optional(),
  labels: z.array(z.string().trim().min(1).max(40)).max(20).optional(), flagged: z.boolean().optional(),
  descriptionDoc: z.unknown().optional(), // validated against lib/rich-text in the data layer
}).strict();
export async function updateWorkItem(itemId: string, patch: z.input<typeof patchSchema>, expectedUpdatedAt?: string) {
  const p = parse(patchSchema, patch);
  if (isErr(p)) return p;
  return run((u) => data.updateWorkItem(u, itemId, p as data.ItemPatch, expectedUpdatedAt));
}
export async function rankItems(ids: string[], prevId: string | null, nextId: string | null, sprintId?: string | null) {
  return run((u) => data.rankItems(u, ids, prevId, nextId, sprintId));
}
export async function moveCard(itemId: string, columnId: string, prevId: string | null, nextId: string | null) {
  return run((u) => data.moveCard(u, itemId, columnId, prevId, nextId));
}
export async function deleteWorkItem(itemId: string) { return run((u) => data.deleteWorkItem(u, itemId)); }
export async function restoreWorkItem(itemId: string) { return run((u) => data.deleteWorkItem(u, itemId, true)); }
export async function addComment(itemId: string, body: string) { return run((u) => data.addComment(u, itemId, body)); }
export async function toggleWatch(itemId: string) { return run((u) => data.toggleWatch(u, itemId)); }
export async function markNotificationsRead(ids?: string[]) { return run((u) => data.markNotificationsRead(u, ids)); }

// ---------------- sprints
export async function getSprintSummary(sprintId: string) {
  try { return await data.getSprintSummary(await uid(), sprintId); } catch (e) { return { ok: false, error: (e as Error).message } as const; }
}
export async function createSprint(boardId: string) { return run((u) => data.createSprint(u, boardId)); }
export async function updateSprint(sprintId: string, patch: { name?: string; goal?: string | null }) { return run((u) => data.updateSprint(u, sprintId, patch)); }
export async function deleteSprint(sprintId: string) { return run((u) => data.deleteSprint(u, sprintId)); }
export async function startSprint(sprintId: string, input: { name: string; goal: string | null; startAt: string; endAt: string }) {
  return run((u) => data.startSprint(u, sprintId, input));
}
export async function completeSprint(sprintId: string, dest: string) { return run((u) => data.completeSprint(u, sprintId, dest)); }

export async function searchItems(q: string) {
  try { return await data.search(await uid(), q); } catch (e) { return { ok: false, error: (e as Error).message } as const; }
}

// ---------------- roles and project settings
const spaceRoleSchema = z.enum(["admin", "member", "viewer"]);
const orgRoleSchema = z.enum(["owner", "admin", "member", "guest"]);
export async function updateSpaceSettings(spaceId: string, input: { name?: string; access?: "open" | "private"; leadId?: string | null }) {
  const p = parse(z.object({ name: z.string().max(80, "Project names are limited to 80 characters.").optional(), access: z.enum(["open", "private"]).optional(), leadId: nullableId.optional() }), input);
  if (isErr(p)) return p;
  return run((u) => data.updateSpace(u, spaceId, p));
}
export async function setSpaceRole(spaceId: string, userId: string, role: "admin" | "member" | "viewer" | null) {
  const p = parse(spaceRoleSchema.nullable(), role);
  if (isErr(p)) return p;
  return run((u) => data.setSpaceRole(u, spaceId, userId, p));
}
export async function setOrgRole(orgId: string, userId: string, role: "owner" | "admin" | "member" | "guest") {
  const p = parse(orgRoleSchema, role);
  if (isErr(p)) return p;
  return run((u) => data.setOrgRole(u, orgId, userId, p));
}
export async function removeOrgMember(orgId: string, userId: string) { return run((u) => data.removeOrgMember(u, orgId, userId)); }
export async function revokeInvite(inviteId: string) { return run((u) => data.revokeInvite(u, inviteId)); }

// ---------------- saved filters
export async function saveFilter(input: { name: string; query: string; shared: boolean }) {
  const p = parse(z.object({
    name: z.string().trim().min(1, "Name the filter.").max(80, "Filter names are limited to 80 characters."),
    query: z.string().trim().min(1, "Search for something first.").max(500, "That search is too long to save."),
    shared: z.boolean(),
  }), input);
  if (isErr(p)) return p;
  return run((u) => data.saveFilter(u, p));
}
export async function deleteFilter(id: string) { return run((u) => data.deleteFilter(u, id)); }

// ---------------- attachments and links
export async function requestAttachmentUpload(itemId: string, f: { filename: string; size: number; mime: string }) {
  const p = parse(z.object({ itemId: id, filename: z.string().min(1).max(255), size: z.number().int().positive(), mime: z.string().max(120) }), { itemId, ...f });
  if (isErr(p)) return p;
  return run((u) => data.requestAttachmentUpload(u, itemId, f));
}
export async function confirmAttachment(itemId: string, f: { key: string; ticket: string; filename: string; size: number; mime: string }) {
  const p = parse(z.object({ itemId: id, key: z.string().min(1).max(400), ticket: z.string().max(100), filename: z.string().min(1).max(255), size: z.number().int().positive(), mime: z.string().max(120) }), { itemId, ...f });
  if (isErr(p)) return p;
  return run((u) => data.confirmAttachment(u, itemId, f));
}
export async function deleteAttachment(attachmentId: string) { return run((u) => data.deleteAttachment(u, attachmentId)); }
export async function addLink(sourceId: string, kind: "blocks" | "relates" | "duplicates" | "clones", targetKey: string) {
  const p = parse(z.object({ sourceId: id, kind: z.enum(["blocks", "relates", "duplicates", "clones"]), targetKey: z.string().max(30) }), { sourceId, kind, targetKey });
  if (isErr(p)) return p;
  return run((u) => data.addLink(u, sourceId, kind, targetKey));
}
export async function removeLink(linkId: string) { return run((u) => data.removeLink(u, linkId)); }

// ---------------- project fields and type defaults
export async function updateSpaceFields(spaceId: string, input: { fields?: { points?: boolean; labels?: boolean; dueDate?: boolean }; cardFields?: string[] }) {
  const p = parse(z.object({ spaceId: id, fields: z.object({ points: z.boolean().optional(), labels: z.boolean().optional(), dueDate: z.boolean().optional() }).strict().optional(), cardFields: z.array(z.enum(["epic", "labels", "priority", "points", "assignee", "dueDate"])).max(6).optional() }), { spaceId, ...input });
  if (isErr(p)) return p;
  return run((u) => data.updateSpaceFields(u, spaceId, { fields: p.fields, cardFields: p.cardFields }));
}
export async function setTypeDefaults(typeId: string, d: { assignee?: string | null; priority?: number; labels?: string[]; points?: number | null; description?: string }) {
  const p = parse(z.object({ typeId: id, assignee: z.union([z.literal("creator"), id]).nullable().optional(), priority: z.number().int().min(1).max(5).optional(), labels: z.array(z.string().max(40)).max(10).optional(), points: z.number().min(0).max(100).nullable().optional(), description: z.string().max(2000).optional() }).strict(), { typeId, ...d });
  if (isErr(p)) return p;
  const { typeId: _t, ...rest } = p; void _t;
  return run((u) => data.setTypeDefaults(u, typeId, rest as Parameters<typeof data.setTypeDefaults>[2]));
}

// ---------------- workflow and board settings
const category = z.enum(["todo", "in_progress", "done"]);
const shortName = (what: string) => z.string().trim().min(1, `Name the ${what}.`).max(40, "Names here are limited to 40 characters.");
export async function addStatus(spaceId: string, input: { name: string; category: "todo" | "in_progress" | "done" }) {
  const p = parse(z.object({ spaceId: id, name: shortName("status"), category }), { spaceId, ...input });
  if (isErr(p)) return p;
  return run((u) => data.addStatus(u, spaceId, p));
}
export async function updateStatus(statusId: string, patch: { name?: string; category?: "todo" | "in_progress" | "done" }) {
  const p = parse(z.object({ statusId: id, name: shortName("status").optional(), category: category.optional() }), { statusId, ...patch });
  if (isErr(p)) return p;
  return run((u) => data.updateStatus(u, statusId, { name: p.name, category: p.category }));
}
export async function deleteStatus(statusId: string, moveTo: string | null) {
  const p = parse(z.object({ statusId: id, moveTo: nullableId }), { statusId, moveTo });
  if (isErr(p)) return p;
  return run((u) => data.deleteStatus(u, p.statusId, p.moveTo));
}
export async function reorderStatuses(spaceId: string, ids: string[]) {
  const p = parse(z.object({ spaceId: id, ids: z.array(id).max(100) }), { spaceId, ids });
  if (isErr(p)) return p;
  return run((u) => data.reorderStatuses(u, p.spaceId, p.ids));
}
export async function saveTransitions(spaceId: string, enforce: boolean, pairs: [string, string][]) {
  const p = parse(z.object({ spaceId: id, enforce: z.boolean(), pairs: z.array(z.tuple([id, id])).max(1000) }), { spaceId, enforce, pairs });
  if (isErr(p)) return p;
  return run((u) => data.saveTransitions(u, p.spaceId, p.enforce, p.pairs));
}
export async function addColumn(spaceId: string, name: string) {
  const p = parse(z.object({ spaceId: id, name: shortName("column") }), { spaceId, name });
  if (isErr(p)) return p;
  return run((u) => data.addColumn(u, p.spaceId, p.name));
}
export async function updateColumn(columnId: string, patch: { name?: string; wipMax?: number | null }) {
  const limit = "Use a whole number from 1 to 999, or leave it empty for no limit.";
  const p = parse(z.object({ columnId: id, name: shortName("column").optional(), wipMax: z.number({ message: limit }).int(limit).min(1, limit).max(999, limit).nullable().optional() }), { columnId, ...patch });
  if (isErr(p)) return p;
  return run((u) => data.updateColumn(u, columnId, { name: p.name, wipMax: p.wipMax }));
}
export async function reorderColumns(spaceId: string, ids: string[]) {
  const p = parse(z.object({ spaceId: id, ids: z.array(id).max(100) }), { spaceId, ids });
  if (isErr(p)) return p;
  return run((u) => data.reorderColumns(u, p.spaceId, p.ids));
}
export async function deleteColumn(columnId: string) {
  const p = parse(id, columnId);
  if (isErr(p)) return p;
  return run((u) => data.deleteColumn(u, p));
}
export async function setStatusColumn(statusId: string, columnId: string | null) {
  const p = parse(z.object({ statusId: id, columnId: nullableId }), { statusId, columnId });
  if (isErr(p)) return p;
  return run((u) => data.setStatusColumn(u, p.statusId, p.columnId));
}
