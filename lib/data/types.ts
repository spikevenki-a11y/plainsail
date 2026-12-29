// Domain types. They mirror schema.sql (camelCase); the Supabase data layer returns the same shapes.

export type OrgRole = "owner" | "admin" | "member" | "guest";
export type SpaceRole = "admin" | "member" | "viewer";
export type StatusCategory = "todo" | "in_progress" | "done";
export type WorkTypeIcon = "epic" | "story" | "task" | "bug" | "subtask";
export type Priority = 1 | 2 | 3 | 4 | 5;

export type User = { id: string; displayName: string; email: string; avatarUrl?: string | null; timeZone: string };
export type Org = { id: string; name: string; slug: string; plan: "free" | "team" | "business"; seatLimit: number };
export type OrgMember = { orgId: string; userId: string; role: OrgRole };
export type Invite = { id: string; orgId: string; email: string; role: Exclude<OrgRole, "owner">; createdAt: string; acceptedAt?: string | null };

export type Space = {
  id: string; orgId: string; key: string; name: string; kind: "scrum" | "kanban";
  access: "open" | "private"; leadId: string | null; nextNumber: number; enforceTransitions: boolean;
  createdAt: string; updatedAt: string;
  /** Optional fields this project uses. Summary, type, status, assignee, priority, epic and sprint are always on. */
  fields: SpaceFields;
  /** What board cards show besides summary, type and key. */
  cardFields: CardField[];
};
export type SpaceFields = { points: boolean; labels: boolean; dueDate: boolean };
export const CARD_FIELDS = ["epic", "labels", "priority", "points", "assignee", "dueDate"] as const;
export type CardField = (typeof CARD_FIELDS)[number];
/** What new items of a type start with. "creator" means whoever creates the item. */
export type TypeDefaults = { assignee?: "creator" | string | null; priority?: 1 | 2 | 3 | 4 | 5; labels?: string[]; points?: number | null; description?: string };
export type SpaceMember = { spaceId: string; userId: string; role: SpaceRole };
export type WorkType = { id: string; spaceId: string; name: string; level: -1 | 0 | 1; icon: WorkTypeIcon; position: number; defaults: TypeDefaults };
export type Status = { id: string; spaceId: string; name: string; category: StatusCategory; position: number };
export type Board = { id: string; spaceId: string; name: string; nextSprintNo: number };
export type BoardColumn = { id: string; boardId: string; name: string; position: number; wipMax: number | null; statusIds: string[] };
export type Sprint = {
  id: string; boardId: string; name: string; goal: string | null; state: "future" | "active" | "closed";
  startAt: string | null; endAt: string | null; completedAt: string | null; position: number;
};
export type WorkItem = {
  id: string; orgId: string; spaceId: string; number: number; key: string;
  typeId: string; statusId: string; parentId: string | null; sprintId: string | null;
  summary: string; description: string; descriptionDoc?: import("../rich-text").RichNode | null; priority: Priority;
  assigneeId: string | null; reporterId: string | null; points: number | null;
  startDate: string | null; dueDate: string | null; labels: string[]; rank: string; flagged: boolean;
  resolvedAt: string | null; deletedAt: string | null; createdAt: string; updatedAt: string;
};
export type SprintItem = { sprintId: string; workItemId: string; addedAfterStart: boolean; pointsAtStart: number | null; outcome: "completed" | "carried_over" | "removed" | null };
export type Comment = { id: string; workItemId: string; authorId: string | null; body: string; createdAt: string; editedAt: string | null };
export type ItemEvent = { id: number; workItemId: string; actorId: string | null; field: string; from: string | null; to: string | null; createdAt: string };
export type Notification = {
  id: string; userId: string; orgId: string; workItemId: string | null; actorId: string | null;
  kind: "mention" | "assigned" | "comment" | "status" | "sprint"; text: string; readAt: string | null; createdAt: string;
};

/** Every mutation returns this, so screens can show the error without try/catch. */
export type Result<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

// ---- view models the screens read (joined, ready to render) ----
export type ItemView = WorkItem & {
  type: WorkType; status: Status;
  assignee: User | null; reporter: User | null;
  parent: Pick<WorkItem, "id" | "key" | "summary"> | null;
  epic: Pick<WorkItem, "id" | "key" | "summary"> | null;
  childCount: number; childDone: number;
};
export type SpaceContext = {
  space: Space; org: Org; role: SpaceRole; types: WorkType[]; statuses: Status[];
  board: Board; columns: BoardColumn[]; people: User[];
  /** Allowed status moves; only applies when space.enforceTransitions is on. from null = from any status. */
  transitions: Transition[];
};
export type Transition = { from: string | null; to: string };
export const moveAllowed = (ctx: { space: Pick<Space, "enforceTransitions">; transitions: Transition[] }, from: string, to: string) =>
  from === to || !ctx.space.enforceTransitions || ctx.transitions.some((t) => t.to === to && (t.from === null || t.from === from));
export type BacklogView = {
  ctx: SpaceContext;
  sprints: (Sprint & { items: ItemView[] })[]; // active first, then future by position
  backlog: ItemView[];
  epics: ItemView[];
};
export type BoardView = {
  ctx: SpaceContext;
  sprint: Sprint | null; // scrum: the active sprint; kanban: null
  items: ItemView[];
  nextSprints: Sprint[]; // future sprints, for the complete dialog
};
export type Attachment = { id: string; filename: string; mimeType: string; sizeBytes: number; createdAt: string; uploaderId: string | null; uploader: string | null };
export type LinkKind = "blocks" | "relates" | "duplicates" | "clones";
export type ItemLink = { id: string; kind: LinkKind; direction: "outward" | "inward"; other: { id: string; key: string; summary: string; status: string; category: StatusCategory; typeIcon: WorkTypeIcon } };
export type ItemDetail = {
  item: ItemView; children: ItemView[]; attachments: Attachment[]; links: ItemLink[]; comments: (Comment & { author: User | null })[];
  history: (ItemEvent & { actor: User | null })[]; ctx: SpaceContext; sprints: Sprint[]; epics: ItemView[]; watching: boolean;
  /** the viewer's own id, for "assign to me" */
  me: string;
};
export type SprintSummary = { sprint: Sprint; done: number; open: number; blockers: string[] };
