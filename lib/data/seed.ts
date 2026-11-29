import { randomUUID } from "node:crypto";
import { generateNKeysBetween } from "fractional-indexing";
import type * as T from "./types";

export type Store = {
  users: T.User[]; orgs: T.Org[]; orgMembers: T.OrgMember[]; invites: T.Invite[];
  spaces: T.Space[]; spaceMembers: T.SpaceMember[]; workTypes: T.WorkType[]; statuses: T.Status[];
  boards: T.Board[]; columns: T.BoardColumn[]; sprints: T.Sprint[]; items: T.WorkItem[];
  sprintItems: T.SprintItem[]; comments: T.Comment[]; events: T.ItemEvent[];
  watchers: { workItemId: string; userId: string }[]; notifications: T.Notification[];
  nextEventId: number;
};

/** Demo workspace. All names and copy are invented for this app. */
export function seed(): Store {
  const s: Store = {
    users: [], orgs: [], orgMembers: [], invites: [], spaces: [], spaceMembers: [], workTypes: [], statuses: [],
    boards: [], columns: [], sprints: [], items: [], sprintItems: [], comments: [], events: [], watchers: [], notifications: [], nextEventId: 1,
  };
  const day = 864e5;
  const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString();
  const date = (offsetDays: number) => iso(offsetDays).slice(0, 10);

  const mk = (displayName: string, email: string, timeZone = "Asia/Kolkata"): T.User => ({ id: randomUUID(), displayName, email, timeZone });
  const [priya, sam, lena, kenji, ana] = [
    mk("Priya Raman", "priya@acme.test"), mk("Sam Okafor", "sam@acme.test", "Europe/London"), mk("Lena Fischer", "lena@acme.test", "Europe/Berlin"),
    mk("Kenji Mori", "kenji@acme.test", "Asia/Tokyo"), mk("Ana Silva", "ana@acme.test", "America/Sao_Paulo"),
  ];
  s.users.push(priya, sam, lena, kenji, ana);
  const org: T.Org = { id: randomUUID(), name: "Acme Studio", slug: "acme-studio", plan: "free", seatLimit: 10 };
  s.orgs.push(org);
  s.orgMembers.push(
    { orgId: org.id, userId: priya.id, role: "owner" }, { orgId: org.id, userId: sam.id, role: "member" },
    { orgId: org.id, userId: lena.id, role: "member" }, { orgId: org.id, userId: kenji.id, role: "guest" }, { orgId: org.id, userId: ana.id, role: "admin" },
  );
  s.invites.push({ id: randomUUID(), orgId: org.id, email: "omar@acme.test", role: "member", createdAt: iso(-2), acceptedAt: null });

  function space(key: string, name: string, kind: "scrum" | "kanban", lead: T.User, extraStatuses: [string, T.StatusCategory][] = []) {
    const sp: T.Space = { id: randomUUID(), orgId: org.id, key, name, kind, access: "open", leadId: lead.id, nextNumber: 1, enforceTransitions: false, createdAt: iso(-60), updatedAt: iso(-1),
      fields: { points: true, labels: true, dueDate: true }, cardFields: ["epic", "labels", "priority", "points", "assignee"] };
    s.spaces.push(sp);
    const types = Object.fromEntries(([["Epic", 1, "epic"], ["Story", 0, "story"], ["Task", 0, "task"], ["Bug", 0, "bug"], ["Sub-task", -1, "subtask"]] as const)
      .map(([n, level, icon], position) => { const t: T.WorkType = { id: randomUUID(), spaceId: sp.id, name: n, level, icon, position, defaults: {} }; s.workTypes.push(t); return [icon, t]; })) as Record<T.WorkTypeIcon, T.WorkType>;
    const base: [string, T.StatusCategory][] = [["To Do", "todo"], ["In Progress", "in_progress"], ...extraStatuses, ["Done", "done"]];
    const statuses = base.map(([n, category], position) => { const st: T.Status = { id: randomUUID(), spaceId: sp.id, name: n, category, position }; s.statuses.push(st); return st; });
    const board: T.Board = { id: randomUUID(), spaceId: sp.id, name: `${key} board`, nextSprintNo: 1 };
    s.boards.push(board);
    statuses.forEach((st, position) => s.columns.push({ id: randomUUID(), boardId: board.id, name: st.name, position, wipMax: st.name === "In Progress" ? 3 : null, statusIds: [st.id] }));
    const st = Object.fromEntries(statuses.map((x) => [x.name, x])) as Record<string, T.Status>;
    return { sp, types, st, board };
  }

  function sprint(board: T.Board, key: string, state: T.Sprint["state"], startOff: number | null, goal: string | null): T.Sprint {
    board.nextSprintNo++;
    const sp: T.Sprint = {
      id: randomUUID(), boardId: board.id, name: `${key} Sprint ${board.nextSprintNo - 1}`, goal, state,
      startAt: startOff == null ? null : iso(startOff), endAt: startOff == null ? null : iso(startOff + 14),
      completedAt: state === "closed" ? iso(startOff! + 14) : null, position: board.nextSprintNo,
    };
    s.sprints.push(sp); return sp;
  }

  type Spec = { t: T.WorkTypeIcon; sum: string; st: string; who?: T.User | null; pts?: number; pr?: T.Priority; sprint?: T.Sprint | null; parent?: string; labels?: string[]; due?: number; desc?: string; flagged?: boolean; age?: number };
  function items(x: ReturnType<typeof space>, specs: Spec[]) {
    const ranks = generateNKeysBetween(null, null, specs.length);
    const byKey: Record<string, T.WorkItem> = {};
    specs.forEach((p, i) => {
      const n = x.sp.nextNumber++;
      const status = x.st[p.st];
      const parent = p.parent ? byKey[p.parent] : null;
      const created = iso(-(p.age ?? 20 - i));
      const it: T.WorkItem = {
        id: randomUUID(), orgId: org.id, spaceId: x.sp.id, number: n, key: `${x.sp.key}-${n}`, typeId: x.types[p.t].id, statusId: status.id,
        parentId: parent?.id ?? null, sprintId: p.t === "subtask" ? parent?.sprintId ?? null : p.sprint?.id ?? null,
        summary: p.sum, description: p.desc ?? "", priority: p.pr ?? 3, assigneeId: p.who === undefined ? null : p.who?.id ?? null,
        reporterId: priya.id, points: p.pts ?? null, startDate: null, dueDate: p.due == null ? null : date(p.due), labels: p.labels ?? [],
        rank: ranks[i], flagged: !!p.flagged, resolvedAt: status.category === "done" ? iso(-2) : null, deletedAt: null, createdAt: created, updatedAt: iso(-(i % 5) / 3),
      };
      s.items.push(it); byKey[p.sum] = it;
      s.events.push({ id: s.nextEventId++, workItemId: it.id, actorId: priya.id, field: "created", from: null, to: "To Do", createdAt: created });
      if (status.category !== "todo") s.events.push({ id: s.nextEventId++, workItemId: it.id, actorId: it.assigneeId ?? priya.id, field: "status", from: "To Do", to: status.name, createdAt: p.sprint?.state === "closed" ? iso(-9) : iso(-(1 + (i % 5))) });
      s.watchers.push({ workItemId: it.id, userId: priya.id });
      if (it.assigneeId && it.assigneeId !== priya.id) s.watchers.push({ workItemId: it.id, userId: it.assigneeId });
      if (it.sprintId) s.sprintItems.push({ sprintId: it.sprintId, workItemId: it.id, addedAfterStart: false, pointsAtStart: it.points, outcome: null });
    });
    return byKey;
  }

  // ---------------- WEB: scrum, mid-sprint
  const web = space("WEB", "Website", "scrum", priya, [["In Review", "in_progress"]]);
  const s0 = sprint(web.board, "WEB", "closed", -20, "Launch the new pricing page");
  const s1 = sprint(web.board, "WEB", "active", -6, "Self-serve password reset and a faster checkout");
  const s2 = sprint(web.board, "WEB", "future", null, null);
  s.spaceMembers.push({ spaceId: web.sp.id, userId: kenji.id, role: "viewer" });
  const w = items(web, [
    { t: "epic", sum: "Accounts and sign-in", st: "In Progress", who: priya },
    { t: "epic", sum: "Checkout speed", st: "In Progress", who: sam },
    { t: "epic", sum: "Help centre refresh", st: "To Do", who: lena },
    { t: "story", sum: "Let people reset their password from the sign-in page", st: "In Progress", who: priya, pts: 5, pr: 2, sprint: s1, parent: "Accounts and sign-in", labels: ["auth"], desc: "Today a reset needs a support ticket. Add a “Forgot password?” link that emails a one-time link valid for 30 minutes.\n\nDone when:\n- link expires after one use\n- rate limited to 3 requests an hour per email" },
    { t: "subtask", sum: "Email template for the reset link", st: "Done", who: lena, pts: 1, parent: "Let people reset their password from the sign-in page" },
    { t: "subtask", sum: "Rate-limit reset requests", st: "To Do", who: sam, pts: 2, parent: "Let people reset their password from the sign-in page" },
    { t: "bug", sum: "Pay button hides behind the footer on small phones", st: "In Review", who: sam, pts: 2, pr: 1, sprint: s1, parent: "Checkout speed", labels: ["mobile"], flagged: true, desc: "Seen on 360px wide screens. The sticky footer covers the button, so people can't pay." },
    { t: "story", sum: "Cache shipping quotes for ten minutes", st: "To Do", who: sam, pts: 3, sprint: s1, parent: "Checkout speed" },
    { t: "task", sum: "Measure checkout time before and after", st: "Done", who: ana, pts: 1, sprint: s1, parent: "Checkout speed" },
    { t: "story", sum: "Remember the last used payment method", st: "To Do", who: null, pts: 5, sprint: s1, parent: "Checkout speed", pr: 2 },
    { t: "task", sum: "Turn on two-step sign-in for staff accounts", st: "In Progress", who: lena, pts: 3, sprint: s1, parent: "Accounts and sign-in", due: 3 },
    { t: "bug", sum: "Session expires while typing a long comment", st: "To Do", who: null, pts: 2, sprint: s2, parent: "Accounts and sign-in", pr: 2 },
    { t: "story", sum: "Search inside help articles", st: "To Do", who: lena, pts: 8, sprint: s2, parent: "Help centre refresh" },
    { t: "story", sum: "Group help articles by topic", st: "To Do", pts: 3, parent: "Help centre refresh" },
    { t: "task", sum: "Write the cookie notice copy", st: "To Do", who: ana, pts: 1, pr: 4, labels: ["legal"] },
    { t: "bug", sum: "Footer links open in the wrong language", st: "To Do", pts: 1, pr: 3 },
    { t: "story", sum: "Show delivery date estimate on the product page", st: "To Do", pts: 5 },
    { t: "task", sum: "Remove the old pricing page redirects", st: "To Do", pts: 1, pr: 5 },
    { t: "story", sum: "Sign in with a magic link", st: "To Do", parent: "Accounts and sign-in" },
    { t: "story", sum: "New pricing page", st: "Done", who: priya, pts: 8, sprint: s0, age: 30 },
  ]);
  // the closed sprint's history
  const pricing = w["New pricing page"];
  pricing.sprintId = s0.id;
  s.sprintItems.find((x) => x.workItemId === pricing.id)!.outcome = "completed";

  // conversation on the flagged bug
  const bug = w["Pay button hides behind the footer on small phones"];
  s.comments.push(
    { id: randomUUID(), workItemId: bug.id, authorId: lena.id, body: "Reproduced on a 360px emulator. Safari is fine, Chrome isn't.", createdAt: iso(-2), editedAt: null },
    { id: randomUUID(), workItemId: bug.id, authorId: sam.id, body: "Fix is up for review. @Priya Raman can you check it on your phone?", createdAt: iso(-0.3), editedAt: null },
  );
  s.notifications.push(
    { id: randomUUID(), userId: priya.id, orgId: org.id, workItemId: bug.id, actorId: sam.id, kind: "mention", text: `mentioned you on ${bug.key}`, readAt: null, createdAt: iso(-0.3) },
    { id: randomUUID(), userId: priya.id, orgId: org.id, workItemId: w["Turn on two-step sign-in for staff accounts"].id, actorId: lena.id, kind: "status", text: `moved ${w["Turn on two-step sign-in for staff accounts"].key} to In Progress`, readAt: null, createdAt: iso(-1) },
    { id: randomUUID(), userId: priya.id, orgId: org.id, workItemId: null, actorId: ana.id, kind: "sprint", text: `started ${s1.name}`, readAt: iso(-5), createdAt: iso(-6) },
  );

  // ---------------- MOB: kanban
  const mob = space("MOB", "Mobile app", "kanban", sam);
  items(mob, [
    { t: "bug", sum: "App crashes when the camera permission is denied", st: "In Progress", who: sam, pr: 1 },
    { t: "story", sum: "Offline mode for saved lists", st: "To Do", who: kenji, pr: 2 },
    { t: "task", sum: "Update app store screenshots", st: "To Do", who: ana, pr: 4 },
    { t: "story", sum: "Dark theme", st: "Done", who: lena },
    { t: "task", sum: "Upgrade the push notification SDK", st: "In Progress", who: sam },
  ]);

  // ---------------- OPS: empty space (shows empty states)
  space("OPS", "Operations", "scrum", ana);
  sprint(s.boards.at(-1)!, "OPS", "future", null, null);
  return s;
}
