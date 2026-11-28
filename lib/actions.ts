"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import * as data from "@/lib/data";
import type { Result } from "@/lib/data/types";
import { SESSION_COOKIE } from "@/lib/session";

// Every action: check the session, validate input with zod, call the data layer.
// The client refreshes the router on success (lib/client-actions.ts): server-side refresh() returned a stale tree here.
async function uid() {
  const id = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!id || !(await data.getUser(id))) throw new Error("Your session ended. Sign in again.");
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
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong. Try again." };
  }
}

const id = z.string().uuid();
const nullableId = id.nullable();

// ---------------- session (fake auth for the slice)
async function setSession(userId: string) {
  (await cookies()).set(SESSION_COOKIE, userId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
}
export async function signInAs(userId: string) {
  if (!(await data.getUser(userId))) return { ok: false, error: "That demo account doesn't exist." } as const;
  await setSession(userId);
  redirect("/");
}
export async function signInWithEmail(_prev: unknown, form: FormData) {
  const email = String(form.get("email") ?? "").trim();
  const u = await data.getUserByEmail(email);
  if (!u) return { ok: false, error: "No account uses that email. Create one below." } as const;
  await setSession(u.id);
  redirect("/");
}
export async function signUp(_prev: unknown, form: FormData) {
  const p = parse(z.object({
    name: z.string().trim().min(1, "Tell us your name.").max(80, "Names are limited to 80 characters."),
    email: z.string().trim().email("Enter a valid email address."),
  }), { name: form.get("name"), email: form.get("email") });
  if (isErr(p)) return p;
  const r = await data.signUp(p.name, p.email);
  if (!r.ok) return r;
  await setSession(r.data.id);
  redirect((await data.listOrgs(r.data.id)).length ? "/" : "/onboarding");
}
export async function signOut() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
export async function resetDemo() {
  data.resetStore();
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

// ---------------- onboarding / tenancy
export async function onboard(input: { orgName: string; spaceName: string; key: string; kind: "scrum" | "kanban"; invites: string }) {
  const p = parse(z.object({
    orgName: z.string().trim().min(1, "Name your team.").max(80),
    spaceName: z.string().trim().min(1, "Name your first space.").max(80),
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
  redirect(`/s/${sp.data.key}/${p.kind === "scrum" ? "backlog" : "board"}${inv?.ok && inv.data.skipped.length ? `?skipped=${encodeURIComponent(inv.data.skipped.join("; "))}` : ""}`);
}
export async function checkKey(orgId: string, key: string) {
  return run((u) => data.keyAvailable(u, orgId, key));
}
export async function createSpace(input: { orgId: string; key: string; name: string; kind: "scrum" | "kanban" }) {
  const p = parse(z.object({ orgId: id, key: z.string(), name: z.string().trim().min(1, "Name the space.").max(80, "Space names are limited to 80 characters."), kind: z.enum(["scrum", "kanban"]) }), input);
  if (isErr(p)) return p;
  return run((u) => data.createSpace(u, p.orgId, p));
}
export async function inviteMembers(orgId: string, emails: string) {
  return run((u) => data.inviteMembers(u, orgId, emails.split(/[\s,;]+/).filter(Boolean)));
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
  startDate: z.string().nullable().optional(), dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31.").nullable().optional(),
  labels: z.array(z.string().trim().min(1).max(40)).max(20).optional(), flagged: z.boolean().optional(),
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
