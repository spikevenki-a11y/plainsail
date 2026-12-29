"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragOverEvent, type DragStartEvent, type Announcements,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronRight, GripVertical, MoreHorizontal, Plus, Inbox, Layers } from "lucide-react";
import { cn } from "@/lib/cn";
import { Avatar, Badge, PriorityIcon, StatusLozenge, WorkTypeIcon, EmptyState } from "@/components/ui/display";
import { Button, IconButton } from "@/components/ui/button";
import { MenuContent, MenuItem, MenuLabel, MenuRoot, MenuSeparator, MenuTrigger, Tooltip } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { ScreenHeader, FilterBar, matches, ItemPanelSlot, StartSprintModal, CompleteSprintModal, EditSprintModal, noFilters, type Filters } from "./screen-bits";
import { createSprint, createWorkItem, deleteSprint, rankItems } from "@/lib/client-actions";
import { daysLeft, shortDate } from "@/lib/format";
import { useTimeZone } from "@/components/ui/time";
import type { BacklogView, ItemDetail, ItemView, Sprint } from "@/lib/data/types";

const BACKLOG = "backlog";
type Lists = Record<string, string[]>;

export function BacklogScreen({ view, detail, notFoundKey, me }: { view: BacklogView; detail: ItemDetail | null; notFoundKey?: string; me: string }) {
  const { ctx } = view;
  const toast = useToast();
  const tz = useTimeZone();
  const [, start] = useTransition();
  const canWrite = ctx.role !== "viewer";
  const isAdmin = ctx.role === "admin";
  const base = `/s/${ctx.space.key}/backlog`;
  const selectedKey = detail?.item.key ?? notFoundKey;

  // ---- data -> lists (re-sync whenever the server sends a fresh view)
  const byId = useMemo(() => {
    const m = new Map<string, ItemView>();
    view.sprints.forEach((s) => s.items.forEach((i) => m.set(i.id, i)));
    view.backlog.forEach((i) => m.set(i.id, i));
    return m;
  }, [view]);
  const fromView = (): Lists => Object.fromEntries([...view.sprints.map((s) => [s.id, s.items.map((i) => i.id)]), [BACKLOG, view.backlog.map((i) => i.id)]]);
  const [lists, setLists] = useState<Lists>(fromView);
  const [syncedView, setSyncedView] = useState(view);
  if (syncedView !== view) { setSyncedView(view); setLists(fromView()); } // fresh server data replaces optimistic state

  const [filters, setFilters] = useState<Filters>(noFilters);
  const [epicFilter, setEpicFilter] = useState<string | null>(null);
  const [showEpics, setShowEpics] = useState(false);
  const visible = (id: string) => { const i = byId.get(id); return !!i && matches(filters, me, i) && (!epicFilter || i.epic?.id === epicFilter); };
  const filtering = !!(filters.text || filters.people.length || filters.mine || filters.types.length || epicFilter);

  // ---- drag and drop
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] } }),
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [origin, setOrigin] = useState<Lists | null>(null);
  const containerOf = (id: string) => (id in lists ? id : Object.keys(lists).find((k) => lists[k].includes(id)));
  const nameOf = (c: string) => (c === BACKLOG ? "Backlog" : view.sprints.find((s) => s.id === c)?.name ?? "");

  function onDragStart(e: DragStartEvent) { setActiveId(String(e.active.id)); setOrigin(lists); }
  function onDragOver(e: DragOverEvent) {
    const a = String(e.active.id), o = e.over ? String(e.over.id) : null;
    if (!o) return;
    const from = containerOf(a), to = containerOf(o);
    if (!from || !to || from === to) return;
    setLists((prev) => {
      const target = prev[to];
      const overIdx = o in prev ? target.length : target.indexOf(o);
      return { ...prev, [from]: prev[from].filter((x) => x !== a), [to]: [...target.slice(0, overIdx), a, ...target.slice(overIdx)] };
    });
  }
  function onDragEnd(e: DragEndEvent) {
    const a = String(e.active.id), o = e.over ? String(e.over.id) : null;
    setActiveId(null);
    if (!o || !origin) { if (origin) setLists(origin); return; }
    const to = containerOf(o)!;
    let next = lists;
    const from = containerOf(a)!;
    if (from === to && !(o in lists)) {
      const oldI = lists[to].indexOf(a), newI = lists[to].indexOf(o);
      if (oldI !== newI) next = { ...lists, [to]: arrayMove(lists[to], oldI, newI) };
    }
    setLists(next);
    const before = origin; setOrigin(null);
    const list = next[to]; const i = list.indexOf(a);
    const origFrom = Object.keys(before).find((k) => before[k].includes(a));
    if (origFrom === to && before[to].indexOf(a) === i) return;
    commitMove(a, to, list[i - 1] ?? null, list[i + 1] ?? null, before);
  }
  function commitMove(id: string, to: string, prevId: string | null, nextId: string | null, rollback: Lists) {
    start(async () => {
      const r = await rankItems([id], prevId, nextId, to === BACKLOG ? null : to);
      if (!r.ok) { setLists(rollback); toast({ tone: "error", title: `Couldn't move ${byId.get(id)?.key}`, body: r.error }); }
    });
  }
  /** Keyboard-and-menu alternative to dragging. */
  function moveTo(id: string, to: string, where: "top" | "bottom") {
    const from = containerOf(id)!;
    const without = { ...lists, [from]: lists[from].filter((x) => x !== id) };
    const target = without[to];
    const list = where === "top" ? [id, ...target] : [...target, id];
    const next = { ...without, [to]: list };
    const rollback = lists;
    setLists(next);
    const i = list.indexOf(id);
    commitMove(id, to, list[i - 1] ?? null, list[i + 1] ?? null, rollback);
    toast({ tone: "info", title: `${byId.get(id)?.key} moved to ${where} of ${nameOf(to)}` });
  }
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${byId.get(String(active.id))?.key}. Use the arrow keys to move, Space to drop, Escape to cancel.`,
    onDragOver: ({ active, over }) => (over ? `${byId.get(String(active.id))?.key} is over ${nameOf(containerOf(String(over.id)) ?? "")}, position ${(lists[containerOf(String(over.id)) ?? ""]?.indexOf(String(active.id)) ?? 0) + 1}.` : "Not over a list."),
    onDragEnd: ({ active, over }) => (over ? `Dropped ${byId.get(String(active.id))?.key} in ${nameOf(containerOf(String(over.id)) ?? "")}.` : `Dropped ${byId.get(String(active.id))?.key}. It's back where it was.`),
    onDragCancel: ({ active }) => `Move cancelled. ${byId.get(String(active.id))?.key} is back where it was.`,
  };

  // ---- modals
  const [startFor, setStartFor] = useState<Sprint | null>(null);
  const [completeFor, setCompleteFor] = useState<Sprint | null>(null);
  const [editFor, setEditFor] = useState<Sprint | null>(null);
  const active = view.sprints.find((s) => s.state === "active");
  const future = view.sprints.filter((s) => s.state === "future");
  const pts = (ids: string[]) => ids.reduce((acc, id) => { const i = byId.get(id); if (i) acc[i.status.category] += i.points ?? 0; return acc; }, { todo: 0, in_progress: 0, done: 0 });
  const sprintTargets = [...view.sprints.map((s) => ({ id: s.id, name: s.name })), { id: BACKLOG, name: "Backlog" }];

  const empty = view.sprints.every((s) => s.items.length === 0) && view.backlog.length === 0;

  return (
    <div className="flex min-h-0 flex-1">
      <div className={cn("flex min-w-0 flex-1 flex-col", selectedKey && "max-md:hidden")}>
        <ScreenHeader
          crumbs={[{ href: "/projects", label: "Projects" }, { href: base, label: ctx.space.name }]} title="Backlog"
          actions={<Button variant="ghost" selected={showEpics} aria-pressed={showEpics} onClick={() => setShowEpics(!showEpics)}><Layers className="size-4" aria-hidden /> Epics</Button>}
        >
          <FilterBar filters={filters} onChange={setFilters} people={ctx.people} types={ctx.types.filter((t) => t.level === 0)} />
        </ScreenHeader>
        <div className="flex min-h-0 flex-1 gap-4 px-4 pb-6 pt-4 sm:px-6">
          {showEpics && (
            <aside aria-label="Epics" className="w-56 shrink-0 overflow-y-auto rounded-md border border-border p-2 max-md:hidden">
              <button type="button" onClick={() => setEpicFilter(null)} aria-pressed={!epicFilter} className={cn("flex w-full items-center rounded-sm px-2 py-1.5 text-left hover:bg-surface-hover", !epicFilter && "bg-accent-subtle font-semibold text-fg-accent")}>All items</button>
              {view.epics.length === 0 && <p className="px-2 py-2 text-sm text-fg-subtle">No epics yet. Create one to group related work.</p>}
              {view.epics.map((e) => (
                <button key={e.id} type="button" onClick={() => setEpicFilter(e.id)} aria-pressed={epicFilter === e.id}
                  className={cn("mt-1 flex w-full flex-col rounded-sm px-2 py-1.5 text-left hover:bg-surface-hover", epicFilter === e.id && "bg-accent-subtle")}>
                  <span className="flex items-center gap-1.5"><WorkTypeIcon type="epic" size={14} /><span className="truncate font-medium">{e.summary}</span></span>
                  <span role="img" className="mt-1 h-1 w-full overflow-hidden rounded-pill bg-surface-hover" aria-label={`${e.childDone} of ${e.childCount} done`}><span className="block h-full bg-success" style={{ width: `${e.childCount ? (e.childDone / e.childCount) * 100 : 0}%` }} /></span>
                </button>
              ))}
            </aside>
          )}
          <div className="min-w-0 flex-1 overflow-y-auto">
            {empty && !canWrite ? (
              <EmptyState icon={<Inbox />} title="An empty backlog" body="Press C to add the first item, or use Create at the top." />
            ) : (
              <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd}
                onDragCancel={() => { setActiveId(null); if (origin) setLists(origin); setOrigin(null); }}
                accessibility={{ announcements, screenReaderInstructions: { draggable: "To pick up an item, press Space. Use the arrow keys to move it, Space to drop, Escape to cancel. Or use the item's More menu to move it." } }}>
                <div className="flex flex-col gap-4">
                  {view.sprints.map((s) => {
                    const ids = lists[s.id] ?? [];
                    const p = pts(ids);
                    const dl = daysLeft(s.endAt);
                    return (
                      <Container key={s.id} id={s.id} title={s.name} tone="sprint"
                        meta={s.state === "active" ? `${shortDate(s.startAt, tz)} – ${shortDate(s.endAt, tz)}${dl != null ? ` · ${dl > 0 ? `${dl} days left` : dl === 0 ? "ends today" : `${-dl} days over`}` : ""}` : s.goal ? undefined : "Not started"}
                        goal={s.goal} ids={ids} visible={visible} byId={byId} points={p} filtering={filtering}
                        canWrite={canWrite} selectedKey={selectedKey} base={base} targets={sprintTargets} onMove={moveTo}
                        onCreate={(summary) => createWorkItem({ spaceId: ctx.space.id, summary, sprintId: s.id, afterId: ids.at(-1) ?? null, position: ids.length ? undefined : "bottom" })}
                        emptyText={s.state === "active" ? "Nothing in this sprint. Drag items in from the backlog." : "Plan this sprint by dragging items here from the backlog."}
                        actions={
                          <>
                            {s.state === "active" && <Tooltip content={isAdmin ? "Close the sprint and move open items" : "Only project admins can complete sprints"}><span><Button size="sm" disabled={!isAdmin} onClick={() => setCompleteFor(s)}>Complete sprint</Button></span></Tooltip>}
                            {s.state === "future" && s.id === future[0]?.id && (
                              <Tooltip content={!isAdmin ? "Only project admins can start sprints" : active ? "Complete the active sprint first" : !ids.length ? "Add items to the sprint first" : "Start this sprint"}>
                                <span><Button size="sm" variant="primary" disabled={!isAdmin || !!active || !ids.length} onClick={() => setStartFor(s)}>Start sprint</Button></span>
                              </Tooltip>
                            )}
                            {canWrite && (
                              <MenuRoot>
                                <MenuTrigger asChild><IconButton label={`${s.name} actions`} icon={<MoreHorizontal />} size="sm" /></MenuTrigger>
                                <MenuContent align="end">
                                  <MenuItem onSelect={() => setEditFor(s)}>Edit name and goal</MenuItem>
                                  {s.state === "future" && <MenuItem danger disabled={!isAdmin} onSelect={() => start(async () => { const r = await deleteSprint(s.id); toast(r.ok ? { tone: "info", title: `${s.name} deleted`, body: `${(r.data as { moved: number }).moved} items went back to the backlog.` } : { tone: "error", title: "Couldn't delete sprint", body: r.error }); })}>Delete sprint</MenuItem>}
                                </MenuContent>
                              </MenuRoot>
                            )}
                          </>
                        }
                      />
                    );
                  })}
                  <Container id={BACKLOG} title="Backlog" tone="backlog" ids={lists[BACKLOG] ?? []} visible={visible} byId={byId} points={pts(lists[BACKLOG] ?? [])} filtering={filtering}
                    canWrite={canWrite} selectedKey={selectedKey} base={base} targets={sprintTargets} onMove={moveTo}
                    onCreate={(summary) => createWorkItem({ spaceId: ctx.space.id, summary, sprintId: null, afterId: (lists[BACKLOG] ?? []).at(-1) ?? null, position: (lists[BACKLOG] ?? []).length ? undefined : "bottom" })}
                    emptyText="The backlog is empty. New work lands here until you plan it into a sprint."
                    actions={canWrite && <Button size="sm" onClick={() => start(async () => { const r = await createSprint(ctx.board.id); if (!r.ok) toast({ tone: "error", title: "Couldn't create sprint", body: r.error }); })}>Create sprint</Button>}
                  />
                </div>
                <DragOverlay>{activeId && byId.get(activeId) ? <div className="@container"><Row item={byId.get(activeId)!} overlay /></div> : null}</DragOverlay>
              </DndContext>
            )}
          </div>
        </div>
      </div>
      <ItemPanelSlot detail={detail} notFoundKey={notFoundKey} base={base} lookup={(k) => [...byId.values()].find((i) => i.key === k)} />
      {startFor && <StartSprintModal open sprint={startFor} onOpenChange={(o) => !o && setStartFor(null)} itemCount={(lists[startFor.id] ?? []).length} points={Object.values(pts(lists[startFor.id] ?? [])).reduce((a, b) => a + b, 0)} />}
      {completeFor && <CompleteSprintModal open sprint={completeFor} futureSprints={future} onOpenChange={(o) => !o && setCompleteFor(null)} />}
      {editFor && <EditSprintModal open sprint={editFor} onOpenChange={(o) => !o && setEditFor(null)} />}
    </div>
  );
}

function Container(props: {
  id: string; title: string; tone: "sprint" | "backlog"; meta?: string; goal?: string | null; ids: string[]; visible: (id: string) => boolean; byId: Map<string, ItemView>;
  points: { todo: number; in_progress: number; done: number }; filtering: boolean; canWrite: boolean; selectedKey?: string; base: string;
  targets: { id: string; name: string }[]; onMove: (id: string, to: string, where: "top" | "bottom") => void;
  onCreate: (summary: string) => Promise<{ ok: boolean; error?: string }>; emptyText: string; actions?: React.ReactNode;
}) {
  const { id, ids, visible, byId } = props;
  const [open, setOpen] = useState(true);
  const { setNodeRef, isOver } = useDroppable({ id });
  const shown = ids.filter(visible);
  const hidden = ids.length - shown.length;
  return (
    <section aria-labelledby={`h-${id}`} className={cn("rounded-md p-2", props.tone === "sprint" && "bg-surface")}>
      <header className="flex min-h-10 flex-wrap items-center gap-x-2 gap-y-1 px-1 py-1">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={`list-${id}`} className="flex min-w-0 items-center gap-1.5 rounded-xs text-left">
          {open ? <ChevronDown className="size-4 shrink-0 text-fg-muted" aria-hidden /> : <ChevronRight className="size-4 shrink-0 text-fg-muted" aria-hidden />}
          <h2 id={`h-${id}`} className="truncate font-semibold">{props.title}</h2>
        </button>
        {props.meta && <span className="truncate text-sm text-fg-muted">{props.meta}</span>}
        <span className="text-sm text-fg-muted">({ids.length} {ids.length === 1 ? "item" : "items"}{hidden > 0 ? `, ${hidden} hidden by filters` : ""})</span>
        <span role="img" className="ml-auto flex items-center gap-1" aria-label={`Story points: ${props.points.todo} to do, ${props.points.in_progress} in progress, ${props.points.done} done`}>
          <span className="rounded-pill bg-status-todo-bg px-1.5 text-xs text-status-todo-text" aria-hidden>{props.points.todo}</span>
          <span className="rounded-pill bg-status-progress-bg px-1.5 text-xs text-status-progress-text" aria-hidden>{props.points.in_progress}</span>
          <span className="rounded-pill bg-status-done-bg px-1.5 text-xs text-status-done-text" aria-hidden>{props.points.done}</span>
        </span>
        {props.actions}
        {props.goal && <p className="w-full pl-6 text-sm text-fg-muted">Goal: {props.goal}</p>}
      </header>
      {open && (
        <div id={`list-${id}`} ref={setNodeRef} className={cn("overflow-hidden rounded-sm border bg-bg", isOver ? "border-focus" : "border-border")}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ul aria-label={props.title} className="@container">
              {ids.map((iid) => {
                const it = byId.get(iid);
                if (!it || !visible(iid)) return null;
                return <SortableRow key={iid} item={it} selected={props.selectedKey === it.key} base={props.base} disabled={!props.canWrite || props.filtering} canWrite={props.canWrite}
                  targets={props.targets.filter((t) => t.id !== props.id)} here={props.id} onMove={props.onMove} />;
              })}
            </ul>
          </SortableContext>
          {shown.length === 0 && (
            <p className="px-4 py-6 text-center text-fg-muted">{hidden > 0 ? "No items match the filters." : props.emptyText}</p>
          )}
          {props.canWrite && <QuickCreate onCreate={props.onCreate} where={props.title} />}
          {props.filtering && ids.length > 0 && <p className="border-t border-border px-3 py-1.5 text-sm text-fg-subtle">Clear the filters to reorder by dragging.</p>}
        </div>
      )}
    </section>
  );
}

function SortableRow({ item, selected, base, disabled, canWrite, targets, here, onMove }: {
  item: ItemView; selected: boolean; base: string; disabled: boolean; canWrite: boolean; targets: { id: string; name: string }[]; here: string;
  onMove: (id: string, to: string, where: "top" | "bottom") => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn(isDragging && "opacity-40")}>
      <Row item={item} selected={selected} base={base}
        handle={!disabled ? <button type="button" {...attributes} {...listeners} aria-label={`Move ${item.key}`} className="flex size-6 cursor-grab items-center justify-center rounded-xs text-fg-subtle hover:bg-surface-hover hover:text-fg active:cursor-grabbing"><GripVertical className="size-4" aria-hidden /></button> : <span className="w-6" />}
        menu={canWrite ? (
          <MenuRoot>
            <MenuTrigger asChild><IconButton label={`More actions for ${item.key}`} icon={<MoreHorizontal />} size="sm" /></MenuTrigger>
            <MenuContent align="end">
              <MenuLabel>Move</MenuLabel>
              <MenuItem onSelect={() => onMove(item.id, here, "top")}>To the top</MenuItem>
              <MenuItem onSelect={() => onMove(item.id, here, "bottom")}>To the bottom</MenuItem>
              {targets.length > 0 && <MenuSeparator />}
              {targets.map((t) => <MenuItem key={t.id} onSelect={() => onMove(item.id, t.id, "bottom")}>To {t.name}</MenuItem>)}
            </MenuContent>
          </MenuRoot>
        ) : null}
      />
    </li>
  );
}

function Row({ item, selected, base, overlay, handle, menu }: { item: ItemView; selected?: boolean; base?: string; overlay?: boolean; handle?: React.ReactNode; menu?: React.ReactNode }) {
  const done = item.status.category === "done";
  return (
    <div className={cn("group flex h-10 items-center gap-2 border-b border-border bg-bg px-1.5 text-base", !overlay && "hover:bg-surface", selected && "bg-surface-selected hover:bg-surface-selected", overlay && "rounded-sm border shadow-card-drag")}>
      {handle ?? <span className="w-6" />}
      <WorkTypeIcon type={item.type.icon} />
      {base ? (
        <Link href={`${base}?item=${item.key}`} scroll={false} aria-current={selected || undefined} className="flex min-w-0 flex-1 items-center gap-2 rounded-xs">
          <span className={cn("shrink-0 font-mono text-xs text-fg-muted", done && "line-through")}>{item.key}</span>
          <span className="truncate">{item.summary}</span>
        </Link>
      ) : <span className="flex min-w-0 flex-1 items-center gap-2"><span className="shrink-0 font-mono text-xs text-fg-muted">{item.key}</span><span className="truncate">{item.summary}</span></span>}
      {item.epic && <span className="hidden max-w-36 truncate rounded-xs bg-surface-sunken px-1.5 text-xs uppercase tracking-wide text-fg-muted @3xl:inline" title={item.epic.summary}>{item.epic.summary}</span>}
      {item.childCount > 0 && <span role="img" className="hidden text-xs text-fg-muted @2xl:inline" aria-label={`${item.childDone} of ${item.childCount} sub-tasks done`}>{item.childDone}/{item.childCount}</span>}
      <StatusLozenge name={item.status.name} category={item.status.category} className="hidden @xl:inline-flex" />
      <span className="hidden @md:inline-flex"><PriorityIcon priority={item.priority} /></span>
      <span className="hidden w-7 text-center @md:inline">{item.points != null ? <Badge>{item.points}</Badge> : <span role="img" className="text-fg-subtle" aria-label="No estimate">–</span>}</span>
      <Avatar name={item.assignee?.displayName} size={24} />
      <span className="w-7">{menu}</span>
    </div>
  );
}

function QuickCreate({ onCreate, where }: { onCreate: (summary: string) => Promise<{ ok: boolean; error?: string }>; where: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} aria-label={`Create item in ${where}`} className="flex h-9 w-full items-center gap-1.5 px-3 text-base text-fg-muted hover:bg-surface hover:text-fg">
        <Plus className="size-4" aria-hidden /> Create
      </button>
    );
  return (
    <form className="border-t border-border p-1.5" onSubmit={(e) => {
      e.preventDefault();
      if (!value.trim()) return;
      start(async () => { const r = await onCreate(value); if (!r.ok) setErr(r.error); else { setValue(""); setErr(undefined); } });
    }}>
      <input autoFocus aria-label={`New item in ${where}`} value={value} maxLength={255} readOnly={pending} aria-busy={pending || undefined}
        onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { setOpen(false); setValue(""); } }} onBlur={() => !value && setOpen(false)}
        placeholder="What needs doing? Enter to add, Esc to close" className="h-control-height-md w-full rounded-sm border-2 border-focus px-2" aria-invalid={!!err || undefined} aria-describedby={err ? "qc-err" : undefined} />
      {err && <p id="qc-err" role="alert" className="mt-1 text-sm text-fg-danger">{err}</p>}
    </form>
  );
}
