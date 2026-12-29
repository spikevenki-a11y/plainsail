"use client";
import { RelTime } from "@/components/ui/time";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Eye, EyeOff, Flag, Link2, MoreHorizontal, Plus, Trash2, ChevronRight, Maximize2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button, IconButton } from "@/components/ui/button";
import { Avatar, PriorityIcon, StatusLozenge, WorkTypeIcon } from "@/components/ui/display";
import { InlineEdit } from "@/components/ui/inline-edit";
import dynamic from "next/dynamic";
import { RichTextView } from "@/components/ui/rich-text-view";
// the editor (Tiptap) is only needed once someone edits, so it loads then, not with the board
const loadEditor = () => import("@/components/ui/rich-text");
const RichTextEditor = dynamic(() => loadEditor().then((m) => m.RichTextEditor), {
  ssr: false,
  loading: () => <div className="h-40 animate-pulse rounded-sm border-2 border-focus bg-surface" aria-busy="true" aria-label="Loading the editor" />,
});
import { isEmptyDoc, textToDoc, type RichNode } from "@/lib/rich-text";
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger, Select, TabsBar } from "@/components/ui/overlays";
import { Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { addComment, createWorkItem, deleteWorkItem, restoreWorkItem, toggleWatch, updateWorkItem } from "@/lib/client-actions";
import { priorityNames } from "@/lib/format";
import { moveAllowed, type ItemDetail } from "@/lib/data/types";
import { Attachments, LinkedItems } from "./item-extras";

const NONE = "none";

export function ItemDetailView({ detail, variant, closeHref }: { detail: ItemDetail; variant: "panel" | "page"; closeHref?: string }) {
  const { item, ctx, me } = detail;
  const router = useRouter();
  const toast = useToast();
  const [, start] = useTransition();
  const readOnly = ctx.role === "viewer";
  const level = item.type.level;

  /** Fire an update; on failure show the reason. Throws for InlineEdit so it can stay in edit mode. */
  async function save(patch: Parameters<typeof updateWorkItem>[1], opts?: { throwOnError?: boolean; conflictCheck?: boolean }) {
    const r = await updateWorkItem(item.id, patch, opts?.conflictCheck ? item.updatedAt : undefined);
    if (!r.ok) {
      if (opts?.throwOnError) throw new Error(r.error);
      toast({ tone: "error", title: `Couldn't update ${item.key}`, body: r.error });
    }
  }
  const set = (patch: Parameters<typeof updateWorkItem>[1]) => start(() => save(patch));

  function remove() {
    start(async () => {
      const r = await deleteWorkItem(item.id);
      if (!r.ok) return toast({ tone: "error", title: "Couldn't delete", body: r.error });
      if (closeHref) router.push(closeHref); else router.push(`/s/${ctx.space.key}/${ctx.space.kind === "scrum" ? "backlog" : "board"}`);
      toast({ tone: "info", title: `${item.key} deleted`, action: { label: "Undo", onClick: () => restoreWorkItem(item.id) } });
    });
  }

  // fields a project has switched off stay hidden, unless this item already has a value in them
  const show = {
    points: ctx.space.fields.points || item.points != null,
    labels: ctx.space.fields.labels || item.labels.length > 0,
    dueDate: ctx.space.fields.dueDate || !!item.dueDate || !!item.startDate,
    startDate: !!item.startDate || (level === 1 && ctx.space.fields.dueDate), // epics are planned as a date range on the timeline
  };
  // fetch the editor in the background as soon as an item is open, so typing right after
  // "Add a description…" never races the download
  useEffect(() => { const t = setTimeout(() => { void loadEditor(); }, 0); return () => clearTimeout(t); }, []);
  // single-key actions while an item is open: s status, a assignee, p priority, m sprint, i assign to me
  const [openField, setOpenField] = useState<null | "status" | "assignee" | "priority" | "sprint">(null);
  const ctl = (f: NonNullable<typeof openField>) => ({ open: openField === f, onOpenChange: (o: boolean) => setOpenField(o ? f : null) });
  const hasSprint = ctx.space.kind === "scrum" && level === 0;
  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
      if (el.closest("[role=dialog], [role=listbox], [role=menu]")) return;
      // a focused dropdown elsewhere keeps its type-to-select; inside this item, shortcuts win
      // (otherwise "i" on the focused Status button would silently pick "In Review")
      if (el.getAttribute("role") === "combobox" && !el.closest("[data-item-fields]")) return;
      const map: Record<string, NonNullable<typeof openField> | undefined> = { s: "status", a: "assignee", p: "priority", m: hasSprint ? "sprint" : undefined };
      const f = map[e.key];
      if (f) { e.preventDefault(); e.stopPropagation(); setOpenField(f); return; }
      if (e.key === "i") {
        e.preventDefault(); e.stopPropagation();
        if (item.assigneeId === me) toast({ tone: "info", title: `${item.key} is already yours` });
        else start(async () => { await save({ assigneeId: me }); toast({ tone: "success", title: `${item.key} assigned to you` }); });
      }
    };
    // capture phase: runs before the focused dropdown's own key handling
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  const statusOptions = ctx.statuses.filter((s) => moveAllowed(ctx, item.statusId, s.id)).map((s) => ({ value: s.id, label: s.name }));
  const parentOptions = level === 0
    ? [{ value: NONE, label: "No epic" }, ...detail.epics.map((e) => ({ value: e.id, label: `${e.key} ${e.summary}` }))]
    : null;

  const header = (
    <div className="flex min-w-0 items-center gap-1.5 text-sm text-fg-muted">
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5">
        <Link href={`/s/${ctx.space.key}/${ctx.space.kind === "scrum" ? "backlog" : "board"}`} className="truncate hover:underline max-sm:hidden">{ctx.space.name}</Link>
        {item.parent && (<><ChevronRight className="size-3.5 shrink-0 max-sm:hidden" aria-hidden /><Link href={`/browse/${item.parent.key}`} className="truncate font-mono text-xs hover:underline" title={item.parent.summary}>{item.parent.key}</Link></>)}
        <ChevronRight className="size-3.5 shrink-0" aria-hidden />
        <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-xs text-fg" aria-current="page"><WorkTypeIcon type={item.type.icon} size={14} />{item.key}</span>
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <IconButton
          label={detail.watching ? "Stop watching" : "Watch"} size="sm" icon={detail.watching ? <Eye /> : <EyeOff />}
          onClick={() => start(async () => { const r = await toggleWatch(item.id); if (r.ok) toast({ tone: "info", title: (r.data as { watching: boolean }).watching ? "You'll get updates on this item" : "You won't get updates on this item" }); })}
        />
        <MenuRoot>
          <MenuTrigger asChild><IconButton label="More actions" icon={<MoreHorizontal />} size="sm" /></MenuTrigger>
          <MenuContent align="end">
            <MenuItem icon={<Link2 />} onSelect={() => { navigator.clipboard?.writeText(`${location.origin}/browse/${item.key}`); toast({ tone: "success", title: "Link copied" }); }}>Copy link</MenuItem>
            <MenuItem icon={<Flag />} disabled={readOnly} onSelect={() => set({ flagged: !item.flagged })}>{item.flagged ? "Remove flag" : "Flag as blocked"}</MenuItem>
            <MenuSeparator />
            <MenuItem icon={<Trash2 />} danger disabled={readOnly} onSelect={remove}>Delete</MenuItem>
          </MenuContent>
        </MenuRoot>
        {variant === "panel" && (
          <>
            <Link href={`/browse/${item.key}`} aria-label="Open full page" title="Open full page" className="inline-flex size-7 items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg"><Maximize2 className="size-4" aria-hidden /></Link>
            {closeHref && <Link href={closeHref} scroll={false} aria-label="Close" title="Close (Esc)" className="inline-flex size-7 items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg"><X className="size-4" aria-hidden /></Link>}
          </>
        )}
      </div>
    </div>
  );

  const titleBlock = (
    <div>
      {item.flagged && <p className="mb-2 flex items-center gap-1.5 rounded-sm bg-warning-subtle px-2 py-1 text-sm text-fg-warning"><Flag className="size-3.5" aria-hidden /> Flagged as blocked</p>}
      <h1 className="sr-only">{item.key}: {item.summary}</h1>
      <InlineEdit label="Summary" value={item.summary} readOnly={readOnly} textClass={variant === "page" ? "text-xl font-semibold" : "text-lg font-semibold"} onSave={(v) => save({ summary: v }, { throwOnError: true, conflictCheck: true })} />
      {!readOnly && level >= 0 && (
        <div className="mt-2 flex gap-2 px-2">
          {level === 0 && <AddChild parentId={item.id} spaceId={ctx.space.id} subtaskTypeId={ctx.types.find((t) => t.level === -1)?.id} label="Add sub-task" />}
          {level === 1 && <AddChild parentId={item.id} spaceId={ctx.space.id} subtaskTypeId={ctx.types.find((t) => t.name === "Task")?.id} label="Add item to epic" />}
        </div>
      )}
    </div>
  );
  const descBlock = <Description key={item.updatedAt} item={item} readOnly={readOnly} />;
  const childrenBlock = (detail.children.length > 0 || level >= 0) && (
        <section className="mt-5" aria-labelledby="children-h">
          <div className="flex items-center gap-2 px-2">
            <h2 id="children-h" className="text-sm font-semibold text-fg-muted">{level === 1 ? "Items in this epic" : "Sub-tasks"}</h2>
            {item.childCount > 0 && (
              <span className="flex items-center gap-2 text-sm text-fg-muted">
                <span className="h-1.5 w-20 overflow-hidden rounded-pill bg-surface-hover" aria-hidden><span className="block h-full bg-success" style={{ width: `${(item.childDone / item.childCount) * 100}%` }} /></span>
                {item.childDone} of {item.childCount} done
              </span>
            )}
          </div>
          {detail.children.length === 0 ? (
            <p className="px-2 py-2 text-fg-subtle">{level === 1 ? "No items in this epic yet." : "No sub-tasks. Break the work down if it's big."}</p>
          ) : (
            <ul className="mt-2 overflow-hidden rounded-sm border border-border">
              {detail.children.map((c) => (
                <li key={c.id} className="flex h-10 items-center gap-2 border-b border-border px-2 last:border-0 hover:bg-surface">
                  <WorkTypeIcon type={c.type.icon} />
                  <Link href={`?item=${c.key}`} scroll={false} className={cn("shrink-0 font-mono text-xs text-fg-muted hover:underline", c.status.category === "done" && "line-through")}>{c.key}</Link>
                  <Link href={`?item=${c.key}`} scroll={false} className="min-w-0 flex-1 truncate hover:underline">{c.summary}</Link>
                  <PriorityIcon priority={c.priority} />
                  <Avatar name={c.assignee?.displayName} size={20} />
                  <StatusLozenge name={c.status.name} category={c.status.category} />
                </li>
              ))}
            </ul>
          )}
        </section>
  );
  const extras = <><Attachments detail={detail} readOnly={readOnly} /><LinkedItems detail={detail} readOnly={readOnly} /></>;
  const activity = <Activity detail={detail} readOnly={readOnly} />;

  const fields = (
    <aside aria-label="Details" data-item-fields className={cn("flex flex-col gap-1", variant === "page" ? "rounded-md border border-border p-3" : "")}>
      <div className="flex flex-wrap items-center gap-2 px-2 pb-2">
        <div className="w-44">
          <Select label="Status" keyshortcuts="s" {...ctl("status")} value={item.statusId} disabled={readOnly} onValueChange={(v) => set({ statusId: v })} options={statusOptions} />
        </div>
      </div>
      <dl className="grid grid-cols-[112px_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 px-2 text-base">
        <dt className="text-fg-muted">Assignee</dt>
        <dd className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 flex-1">
            <Select label="Assignee" keyshortcuts="a" {...ctl("assignee")} size="sm" disabled={readOnly} value={item.assigneeId ?? NONE} onValueChange={(v) => set({ assigneeId: v === NONE ? null : v })}
              options={[{ value: NONE, label: "Unassigned" }, ...ctx.people.map((p) => ({ value: p.id, label: p.displayName }))]} />
          </div>
        </dd>
        <dt className="text-fg-muted">Priority</dt>
        <dd><Select label="Priority" keyshortcuts="p" {...ctl("priority")} size="sm" disabled={readOnly} value={String(item.priority)} onValueChange={(v) => set({ priority: Number(v) })}
          options={priorityNames.map((n, i) => ({ value: String(i + 1), label: n, icon: <PriorityIcon priority={(i + 1) as 1} /> }))} /></dd>
        {level >= 0 && show.points && (<>
          <dt className="text-fg-muted">Story points</dt>
          <dd><InlineEdit label="Story points" value={item.points == null ? "" : String(item.points)} placeholder="None" readOnly={readOnly}
            onSave={async (v) => { const n = v === "" ? null : Number(v); if (n !== null && Number.isNaN(n)) throw new Error("Points must be a number."); await save({ points: n }, { throwOnError: true }); }} /></dd>
        </>)}
        {ctx.space.kind === "scrum" && level === 0 && (<>
          <dt className="text-fg-muted">Sprint</dt>
          <dd><Select label="Sprint" keyshortcuts="m" {...ctl("sprint")} size="sm" disabled={readOnly} value={item.sprintId ?? NONE} onValueChange={(v) => set({ sprintId: v === NONE ? null : v })}
            options={[{ value: NONE, label: "Backlog" }, ...detail.sprints.map((s) => ({ value: s.id, label: `${s.name}${s.state === "active" ? " (active)" : s.state === "closed" ? " (closed)" : ""}` }))]} /></dd>
        </>)}
        {parentOptions && (<>
          <dt className="text-fg-muted">Epic</dt>
          <dd><Select label="Epic" size="sm" disabled={readOnly} value={item.parentId ?? NONE} onValueChange={(v) => set({ parentId: v === NONE ? null : v })} options={parentOptions} /></dd>
        </>)}
        {show.labels && (<>
        <dt className="text-fg-muted">Labels</dt>
        <dd><InlineEdit label="Labels" value={item.labels.join(", ")} placeholder="None" readOnly={readOnly}
          onSave={(v) => save({ labels: v.split(",").map((x) => x.trim()).filter(Boolean) }, { throwOnError: true })} /></dd>
        </>)}
        {show.startDate && (<>
        <dt className="text-fg-muted"><label htmlFor={`start-${item.id}`}>Start date</label></dt>
        <dd><input id={`start-${item.id}`} type="date" disabled={readOnly} defaultValue={item.startDate ?? ""} key={item.startDate}
          onChange={(e) => set({ startDate: e.target.value || null })}
          className="h-control-height-sm w-full rounded-sm border border-transparent bg-transparent px-2 hover:border-border-input disabled:text-fg-muted" /></dd>
        </>)}
        {show.dueDate && (<>
        <dt className="text-fg-muted"><label htmlFor={`due-${item.id}`}>Due date</label></dt>
        <dd><input id={`due-${item.id}`} type="date" disabled={readOnly} defaultValue={item.dueDate ?? ""} key={item.dueDate}
          onChange={(e) => set({ dueDate: e.target.value || null })}
          className="h-control-height-sm w-full rounded-sm border border-transparent bg-transparent px-2 hover:border-border-input disabled:text-fg-muted" /></dd>
        </>)}
        <dt className="text-fg-muted">Reporter</dt>
        <dd className="flex items-center gap-2 px-2"><Avatar name={item.reporter?.displayName} size={20} /><span className="truncate">{item.reporter?.displayName ?? "Unknown"}</span></dd>
      </dl>
      <p className="mt-3 px-2 text-sm text-fg-subtle">Created <RelTime iso={item.createdAt} /> · Updated <RelTime iso={item.updatedAt} /></p>
      {readOnly && <p className="mx-2 mt-2 rounded-sm bg-info-subtle px-2 py-1 text-sm text-fg-info">You have view-only access to this project.</p>}
    </aside>
  );

  return variant === "page" ? (
    <div className="mx-auto w-full max-w-content-max px-4 py-4 sm:px-6">
      {header}
      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]"><div className="min-w-0">{titleBlock}{descBlock}{childrenBlock}{extras}{activity}</div><div className="lg:sticky lg:top-4 lg:self-start">{fields}</div></div>
    </div>
  ) : (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center border-b border-border px-3">{header}</div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {titleBlock}
        <div className="mt-3 rounded-md border border-border py-2">{fields}</div>
        {descBlock}
        {childrenBlock}
        {extras}
        {activity}
      </div>
    </div>
  );
}

function AddChild({ parentId, spaceId, subtaskTypeId, label }: { parentId: string; spaceId: string; subtaskTypeId?: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  if (!subtaskTypeId) return null;
  if (!open) return <Button size="sm" onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden /> {label}</Button>;
  return (
    <form
      className="flex w-full flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim()) return setOpen(false);
        start(async () => {
          const r = await createWorkItem({ spaceId, typeId: subtaskTypeId, parentId, summary: value, position: "bottom" });
          if (!r.ok) setErr(r.error); else { setValue(""); setErr(undefined); }
        });
      }}
    >
      <div className="flex gap-2">
        <input autoFocus aria-label={label} value={value} readOnly={pending} aria-busy={pending || undefined} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          placeholder="What needs doing? Press Enter to add" className="h-control-height-md min-w-0 flex-1 rounded-sm border-2 border-focus px-2" maxLength={255} />
        <Button type="submit" variant="primary" loading={pending}>Add</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>Done</Button>
      </div>
      {err && <p role="alert" className="text-sm text-fg-danger">{err}</p>}
    </form>
  );
}

function Activity({ detail, readOnly }: { detail: ItemDetail; readOnly: boolean }) {
  const [tab, setTab] = useState("comments");
  const [body, setBody] = useState("");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const mentionables = detail.ctx.people;
  return (
    <section className="mt-6" aria-label="Activity">
      <TabsBar label="Activity" value={tab} onValueChange={setTab} tabs={[{ value: "comments", label: "Comments", count: detail.comments.length }, { value: "history", label: "History" }]}
        panels={{
          comments: (
        <div className="mt-3 flex flex-col gap-4">
          {!readOnly && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => { const r = await addComment(detail.item.id, body); if (!r.ok) setErr(r.error); else { setBody(""); setErr(undefined); } });
              }}
              className="flex flex-col gap-2"
            >
              <Textarea aria-label="Add a comment" rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add a comment. Type @ and a name to mention someone."
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }} aria-invalid={!!err || undefined} />
              {body.match(/@(\w*)$/) && (
                <div role="listbox" aria-label="Mention someone" className="flex flex-wrap gap-1">
                  {mentionables.filter((p) => p.displayName.toLowerCase().startsWith(body.match(/@(\w*)$/)![1].toLowerCase())).slice(0, 5).map((p) => (
                    <button key={p.id} type="button" role="option" aria-selected={false} onClick={() => setBody(body.replace(/@(\w*)$/, `@${p.displayName} `))}
                      className="flex items-center gap-1.5 rounded-pill border border-border px-2 py-0.5 text-sm hover:bg-surface-hover"><Avatar name={p.displayName} size={20} />{p.displayName}</button>
                  ))}
                </div>
              )}
              {err && <p role="alert" className="text-sm text-fg-danger">{err}</p>}
              {body && <div className="flex gap-2"><Button type="submit" variant="primary" size="sm" loading={pending}>Save comment</Button><Button size="sm" variant="ghost" onClick={() => setBody("")}>Cancel</Button></div>}
            </form>
          )}
          {detail.comments.length === 0 ? <p className="text-fg-subtle">No comments yet.</p> : (
            <ol className="flex flex-col gap-4">
              {[...detail.comments].reverse().map((c) => (
                <li key={c.id} className="flex gap-3">
                  <Avatar name={c.author?.displayName} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm"><strong className="font-semibold">{c.author?.displayName ?? "Former member"}</strong> <span className="text-fg-muted"><RelTime iso={c.createdAt} /></span></p>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-md">{renderMentions(c.body, mentionables.map((p) => p.displayName))}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      ),
          history: (
        <ol className="mt-3 flex flex-col gap-3">
          {detail.history.map((h) => (
            <li key={h.id} className="flex gap-3 text-base">
              <Avatar name={h.actor?.displayName} size={24} />
              <p className="min-w-0 flex-1">
                <strong className="font-semibold">{h.actor?.displayName ?? "Someone"}</strong>{" "}
                {h.field === "created" ? "created this item" : h.field === "deleted" ? "deleted this item" : h.field === "restored" ? "restored this item" : h.field === "description" ? "updated the description" : (
                  <>changed <span className="font-semibold">{fieldName(h.field)}</span>{h.from ? <> from <span className="text-fg-muted line-through">{h.from}</span></> : null} to <span className="font-semibold">{h.to ?? "none"}</span></>
                )}
                <span className="block text-sm text-fg-muted"><RelTime iso={h.createdAt} withDate /></span>
              </p>
            </li>
          ))}
        </ol>
      ),
        }} />
    </section>
  );
}
const fieldName = (f: string) => ({ status: "status", assignee: "assignee", sprint: "sprint", points: "story points", priority: "priority", parent: "parent", dueDate: "due date", type: "work type", summary: "summary", flagged: "flag" } as Record<string, string>)[f] ?? f;

function renderMentions(text: string, names: string[]) {
  if (!names.length) return text;
  const re = new RegExp(`(@(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))`, "g");
  return text.split(re).map((part, i) => (part.startsWith("@") && names.includes(part.slice(1)) ? <span key={i} className="rounded-xs bg-accent-subtle px-0.5 text-fg-accent">{part}</span> : part));
}

/** Rich-text description: a read-only rendering, and an editor when you choose to edit. */
function Description({ item, readOnly }: { item: ItemDetail["item"]; readOnly: boolean }) {
  const doc: RichNode = item.descriptionDoc ?? textToDoc(item.description ?? "");
  const empty = isEmptyDoc(doc);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <section className="mt-5" aria-labelledby={`desc-${item.id}`}>
      <div className="flex items-center gap-2 px-2">
        <h2 id={`desc-${item.id}`} className="text-sm font-semibold text-fg-muted">Description</h2>
        {!readOnly && !editing && !empty && <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>Edit</Button>}
      </div>
      {editing ? (
        <div className="mt-1">
          <RichTextEditor initial={doc} label="Description" placeholder="Describe the work. Type ## for a heading, - for a list, ``` for code." saving={pending} error={error}
            onCancel={() => { setEditing(false); setError(undefined); }}
            onSave={(next) => start(async () => {
              const r = await updateWorkItem(item.id, { descriptionDoc: next }, item.updatedAt);
              if (!r.ok) setError(r.error); else { setError(undefined); setEditing(false); }
            })} />
        </div>
      ) : empty ? (
        readOnly ? <p className="px-2 py-1 text-fg-subtle">No description.</p>
          : <button type="button" onClick={() => setEditing(true)} className="mt-1 block w-full rounded-sm px-2 py-2 text-left text-md text-fg-subtle hover:bg-surface-hover">Add a description…</button>
      ) : (
        // double-click to edit as a shortcut; the Edit button is the accessible way in
        <div className="mt-1 rounded-sm px-2 py-1 hover:bg-surface" onDoubleClick={() => !readOnly && setEditing(true)}>
          <RichTextView doc={doc} />
        </div>
      )}
    </section>
  );
}
