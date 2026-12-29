"use client";
import Link from "next/link";
import { createContext, useContext, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragOverEvent, type DragStartEvent, type Announcements,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Flag, Plus, Rocket, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/cn";
import { Avatar, Badge, PriorityIcon, WorkTypeIcon, EmptyState } from "@/components/ui/display";
import { Button, IconButton, buttonStyles } from "@/components/ui/button";
import { MenuContent, MenuItem, MenuLabel, MenuRoot, MenuTrigger, Tooltip } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { ScreenHeader, FilterBar, matches, ItemPanelSlot, CompleteSprintModal, noFilters, type Filters } from "./screen-bits";
import { createWorkItem, moveCard } from "@/lib/client-actions";
import { daysLeft } from "@/lib/format";
import type { BoardView, CardField, ItemDetail, ItemView } from "@/lib/data/types";

type Cols = Record<string, string[]>;

export function BoardScreen(props: { view: BoardView; detail: ItemDetail | null; notFoundKey?: string; me: string }) {
  const cardFields = useMemo(() => new Set(props.view.ctx.space.cardFields), [props.view.ctx.space.cardFields]);
  return <CardFieldsContext.Provider value={cardFields}><BoardScreenInner {...props} /></CardFieldsContext.Provider>;
}
function BoardScreenInner({ view, detail, notFoundKey, me }: { view: BoardView; detail: ItemDetail | null; notFoundKey?: string; me: string }) {
  const { ctx, sprint } = view;
  const toast = useToast();
  const [, start] = useTransition();
  const canWrite = ctx.role !== "viewer";
  const base = `/s/${ctx.space.key}/board`;
  const selectedKey = detail?.item.key ?? notFoundKey;

  const byId = useMemo(() => new Map(view.items.map((i) => [i.id, i])), [view]);
  const colOfStatus = useMemo(() => { const m = new Map<string, string>(); ctx.columns.forEach((c) => c.statusIds.forEach((s) => m.set(s, c.id))); return m; }, [ctx.columns]);
  const fromView = (): Cols => {
    const cols: Cols = Object.fromEntries(ctx.columns.map((c) => [c.id, []]));
    view.items.forEach((i) => { const c = colOfStatus.get(i.statusId); if (c) cols[c].push(i.id); });
    return cols;
  };
  const [cols, setCols] = useState<Cols>(fromView);
  const [syncedView, setSyncedView] = useState(view);
  if (syncedView !== view) { setSyncedView(view); setCols(fromView()); }
  const unmapped = view.items.filter((i) => !colOfStatus.has(i.statusId)).length;

  const [filters, setFilters] = useState<Filters>(noFilters);
  const visible = (id: string) => { const i = byId.get(id); return !!i && matches(filters, me, i); };
  const filtering = !!(filters.text || filters.people.length || filters.mine || filters.types.length);
  const boardPeople = ctx.people.filter((p) => view.items.some((i) => i.assigneeId === p.id));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] } }),
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [origin, setOrigin] = useState<Cols | null>(null);
  const colOf = (id: string) => (id in cols ? id : Object.keys(cols).find((k) => cols[k].includes(id)));
  const colName = (id?: string) => ctx.columns.find((c) => c.id === id)?.name ?? "";

  function onDragStart(e: DragStartEvent) { setActiveId(String(e.active.id)); setOrigin(cols); }
  function onDragOver(e: DragOverEvent) {
    const a = String(e.active.id), o = e.over ? String(e.over.id) : null;
    if (!o) return;
    const from = colOf(a), to = colOf(o);
    if (!from || !to || from === to) return;
    setCols((prev) => {
      const target = prev[to]; const idx = o in prev ? target.length : target.indexOf(o);
      return { ...prev, [from]: prev[from].filter((x) => x !== a), [to]: [...target.slice(0, idx), a, ...target.slice(idx)] };
    });
  }
  function onDragEnd(e: DragEndEvent) {
    const a = String(e.active.id), o = e.over ? String(e.over.id) : null;
    setActiveId(null);
    const before = origin; setOrigin(null);
    if (!o || !before) { if (before) setCols(before); return; }
    const to = colOf(o)!;
    let next = cols;
    if (colOf(a) === to && !(o in cols)) {
      const oi = cols[to].indexOf(a), ni = cols[to].indexOf(o);
      if (oi !== ni) next = { ...cols, [to]: arrayMove(cols[to], oi, ni) };
    }
    setCols(next);
    const list = next[to]; const i = list.indexOf(a);
    const fromCol = Object.keys(before).find((k) => before[k].includes(a));
    if (fromCol === to && before[to].indexOf(a) === i) return;
    commit(a, to, list[i - 1] ?? null, list[i + 1] ?? null, before);
  }
  function commit(id: string, to: string, prevId: string | null, nextId: string | null, rollback: Cols) {
    start(async () => {
      const r = await moveCard(id, to, prevId, nextId);
      if (!r.ok) { setCols(rollback); toast({ tone: "error", title: `Couldn't move ${byId.get(id)?.key}`, body: r.error }); }
    });
  }
  function moveToColumn(id: string, to: string) {
    const from = colOf(id)!;
    const rollback = cols;
    const list = [...cols[to].filter((x) => x !== id), id];
    setCols({ ...cols, [from]: cols[from].filter((x) => x !== id), [to]: list });
    commit(id, to, list.at(-2) ?? null, null, rollback);
  }
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${byId.get(String(active.id))?.key}. Arrow keys move it between columns and up or down. Space drops it, Escape cancels.`,
    onDragOver: ({ active, over }) => (over ? `${byId.get(String(active.id))?.key} is over ${colName(colOf(String(over.id)))}.` : "Not over a column."),
    onDragEnd: ({ active, over }) => (over ? `${byId.get(String(active.id))?.key} dropped in ${colName(colOf(String(over.id)))}.` : "Dropped outside the board. Nothing changed."),
    onDragCancel: ({ active }) => `Cancelled. ${byId.get(String(active.id))?.key} is back where it was.`,
  };

  const [completeOpen, setCompleteOpen] = useState(false);
  const dl = daysLeft(sprint?.endAt ?? null);

  if (ctx.space.kind === "scrum" && !sprint) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <ScreenHeader crumbs={[{ href: "/projects", label: "Projects" }, { href: base, label: ctx.space.name }]} title="Active sprint" />
        <div className="flex flex-1 items-center justify-center">
          <EmptyState icon={<Rocket />} title="No sprint is running" body="Start a sprint from the backlog and its items line up here, ready to move."
            action={<Link href={`/s/${ctx.space.key}/backlog`} className={buttonStyles({ variant: "primary" })}>Go to the backlog</Link>} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1">
      <div className={cn("flex min-w-0 flex-1 flex-col", selectedKey && "max-md:hidden")}>
        <ScreenHeader
          crumbs={[{ href: "/projects", label: "Projects" }, { href: base, label: ctx.space.name }]}
          title={sprint ? sprint.name : "Board"}
          actions={(
            <>
              {ctx.role === "admin" && <Link href={`${base}/settings`} className={buttonStyles({ variant: "ghost" })}>Board settings</Link>}
              {sprint && <>
              {dl != null && <span className={cn("text-sm", dl < 0 ? "text-fg-danger" : "text-fg-muted")}>{dl > 0 ? `${dl} days left` : dl === 0 ? "Ends today" : `${-dl} days past the end date`}</span>}
              <Tooltip content={ctx.role === "admin" ? "Close the sprint and move open items" : "Only project admins can complete sprints"}>
                <span><Button disabled={ctx.role !== "admin"} onClick={() => setCompleteOpen(true)}>Complete sprint</Button></span>
              </Tooltip>
              </>}
            </>
          )}
        >
          {sprint?.goal && <p className="mt-1 text-fg-muted">Goal: {sprint.goal}</p>}
          <FilterBar filters={filters} onChange={setFilters} people={boardPeople} types={ctx.types.filter((t) => t.level >= -1 && t.level <= 0)} />
          {unmapped > 0 && <p className="mt-2 text-sm text-fg-warning">{unmapped} {unmapped === 1 ? "item has a status" : "items have statuses"} not shown on any column.</p>}
        </ScreenHeader>
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd}
          onDragCancel={() => { setActiveId(null); if (origin) setCols(origin); setOrigin(null); }}
          accessibility={{ announcements, screenReaderInstructions: { draggable: "To pick up a card, focus it and press Space. Arrow keys move it, Space drops it, Escape cancels. Or use the card's Move menu." } }}>
          <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-4 pt-4 sm:px-6" role="list" aria-label="Board columns">
            {ctx.columns.map((c, ci) => (
              <Column key={c.id} id={c.id} name={c.name} wipMax={c.wipMax} ids={cols[c.id] ?? []} visible={visible} byId={byId} filtering={filtering}
                canWrite={canWrite} selectedKey={selectedKey} base={base} columns={ctx.columns.map((x) => ({ id: x.id, name: x.name }))} onMoveTo={moveToColumn}
                onCreate={ci === 0 && canWrite && c.statusIds.length > 0 ? (summary) => createWorkItem({ spaceId: ctx.space.id, summary, statusId: c.statusIds[0], sprintId: sprint?.id ?? null, position: "bottom" }) : undefined} />
            ))}
          </div>
          <DragOverlay>{activeId && byId.get(activeId) ? <Card item={byId.get(activeId)!} dragging /> : null}</DragOverlay>
        </DndContext>
      </div>
      <ItemPanelSlot detail={detail} notFoundKey={notFoundKey} base={base} lookup={(k) => view.items.find((i) => i.key === k)} />
      {sprint && completeOpen && <CompleteSprintModal open sprint={sprint} futureSprints={view.nextSprints} onOpenChange={setCompleteOpen} />}
    </div>
  );
}

function Column(props: {
  id: string; name: string; wipMax: number | null; ids: string[]; visible: (id: string) => boolean; byId: Map<string, ItemView>; filtering: boolean; canWrite: boolean;
  selectedKey?: string; base: string; columns: { id: string; name: string }[]; onMoveTo: (id: string, col: string) => void; onCreate?: (s: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: props.id });
  const count = props.ids.length;
  const over = props.wipMax != null && count > props.wipMax;
  const shown = props.ids.filter(props.visible);
  return (
    <section role="listitem" aria-label={`${props.name}, ${count} ${count === 1 ? "item" : "items"}${over ? `, over the limit of ${props.wipMax}` : ""}`}
      className={cn("flex w-board-column-width shrink-0 flex-col rounded-md bg-surface-sunken", over && "bg-wip-exceeded-bg")}>
      <header className="flex h-10 shrink-0 items-center gap-2 px-3">
        <h2 className="truncate text-xs uppercase tracking-wide text-fg-muted">{props.name}</h2>
        <span className={cn("text-xs", over ? "font-semibold text-fg-danger" : "text-fg-muted")}>{count}{props.wipMax != null && ` / ${props.wipMax}`}</span>
        {over && <span className="sr-only">Over the work-in-progress limit</span>}
      </header>
      <div ref={setNodeRef} className={cn("flex min-h-24 flex-1 flex-col gap-1.5 overflow-y-auto rounded-b-md px-1.5 pb-1.5", isOver && "outline-2 -outline-offset-2 outline-focus")}>
        <SortableContext items={props.ids} strategy={verticalListSortingStrategy}>
          {props.ids.map((id) => {
            const it = props.byId.get(id);
            if (!it || !props.visible(id)) return null;
            return <SortableCard key={id} item={it} selected={props.selectedKey === it.key} base={props.base} disabled={!props.canWrite || props.filtering} canWrite={props.canWrite}
              columns={props.columns.filter((c) => c.id !== props.id)} onMoveTo={props.onMoveTo} />;
          })}
        </SortableContext>
        {shown.length === 0 && <p className="rounded-sm border border-dashed border-border-strong p-3 text-center text-sm text-fg-subtle">{props.ids.length ? "No cards match the filters" : "No items"}</p>}
        {props.onCreate && <ColumnCreate onCreate={props.onCreate} where={props.name} />}
      </div>
    </section>
  );
}

function SortableCard({ item, selected, base, disabled, canWrite, columns, onMoveTo }: { item: ItemView; selected: boolean; base: string; disabled: boolean; canWrite: boolean; columns: { id: string; name: string }[]; onMoveTo: (id: string, col: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, disabled });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn(isDragging && "opacity-40")} {...(!disabled ? listeners : {})} aria-describedby={!disabled ? attributes["aria-describedby"] : undefined}>
      <Card item={item} selected={selected} base={base}
        menu={canWrite ? (
          <MenuRoot>
            <MenuTrigger asChild><IconButton label={`Move ${item.key}`} icon={<MoreHorizontal />} size="sm" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100" /></MenuTrigger>
            <MenuContent align="end">
              <MenuLabel>Move to</MenuLabel>
              {columns.map((c) => <MenuItem key={c.id} onSelect={() => onMoveTo(item.id, c.id)}>{c.name}</MenuItem>)}
            </MenuContent>
          </MenuRoot>
        ) : null}
      />
    </div>
  );
}

function Card({ item, selected, base, dragging, menu }: { item: ItemView; selected?: boolean; base?: string; dragging?: boolean; menu?: React.ReactNode }) {
  const done = item.status.category === "done";
  return (
    <article className={cn("group relative rounded-sm bg-bg shadow-card", selected && "outline-2 outline-focus", dragging && "rotate-[1.5deg] cursor-grabbing shadow-card-drag", item.flagged && "bg-warning-subtle")}>
      {base ? (
        <Link href={`${base}?item=${item.key}`} scroll={false} aria-current={selected || undefined} className="block rounded-sm p-3 pr-9 hover:bg-surface focus-visible:outline-offset-0">
          <CardBody item={item} done={done} />
        </Link>
      ) : <div className="p-3 pr-9"><CardBody item={item} done={done} /></div>}
      {/* keep the menu's keys and pointer out of the drag sensors */}
      <div className="absolute right-1 top-1" onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>{menu}</div>
    </article>
  );
}
const dayFmt = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const noSubscribe = () => () => {};
/** "Due Dec 4", or "Overdue · Dec 4" once that day has passed in the viewer's own calendar (checked in the browser only). */
function DueChip({ date, done }: { date: string; done: boolean }) {
  const today = useSyncExternalStore(noSubscribe, () => new Date().toLocaleDateString("en-CA"), () => null);
  const overdue = !done && today !== null && date < today;
  return <span className={cn("rounded-xs px-1.5 text-xs", overdue ? "bg-danger-subtle text-fg-danger" : "bg-surface-sunken text-fg-muted")}>{overdue ? "Overdue · " : "Due "}{dayFmt.format(new Date(`${date}T00:00:00Z`))}</span>;
}

/** Which optional fields cards show; set per project in Project settings. */
const CardFieldsContext = createContext<ReadonlySet<CardField>>(new Set(["epic", "labels", "priority", "points", "assignee"]));
function CardBody({ item, done }: { item: ItemView; done: boolean }) {
  const f = useContext(CardFieldsContext);
  const epic = f.has("epic") && item.epic, labels = f.has("labels") ? item.labels : [];
  const due = f.has("dueDate") && item.dueDate;
  return (
    <>
      <p className="line-clamp-3 break-words text-base text-fg">{item.summary}</p>
      {(epic || labels.length > 0 || due) && (
        <div className="mt-2 flex flex-wrap gap-1">
          {epic && <span className="max-w-full truncate rounded-xs bg-surface-sunken px-1.5 text-xs uppercase tracking-wide text-fg-muted">{item.epic!.summary}</span>}
          {labels.map((l) => <span key={l} className="rounded-xs border border-border px-1.5 text-xs text-fg-muted">{l}</span>)}
          {due && <DueChip date={item.dueDate!} done={done} />}
        </div>
      )}
      <div className="mt-3 flex items-center gap-2">
        <WorkTypeIcon type={item.type.icon} />
        <span className={cn("font-mono text-xs text-fg-muted", done && "line-through")}>{item.key}</span>
        {item.flagged && <Flag className="size-3.5 text-fg-warning" aria-label="Flagged" />}
        {item.childCount > 0 && <span role="img" className="text-xs text-fg-muted" aria-label={`${item.childDone} of ${item.childCount} sub-tasks done`}>{item.childDone}/{item.childCount}</span>}
        <span className="ml-auto flex items-center gap-2">
          {f.has("priority") && <PriorityIcon priority={item.priority} />}
          {f.has("points") && item.points != null && <Badge>{item.points}</Badge>}
          {f.has("assignee") && <Avatar name={item.assignee?.displayName} size={24} />}
        </span>
      </div>
    </>
  );
}

function ColumnCreate({ onCreate, where }: { onCreate: (s: string) => Promise<{ ok: boolean; error?: string }>; where: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  if (!open) return <Button variant="ghost" size="sm" className="justify-start" aria-label={`Create item in ${where}`} onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden /> Create</Button>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!value.trim()) return; start(async () => { const r = await onCreate(value); if (!r.ok) setErr(r.error); else { setValue(""); setErr(undefined); } }); }}>
      <textarea autoFocus rows={2} aria-label={`New item in ${where}`} value={value} maxLength={255} readOnly={pending} aria-busy={pending || undefined} onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } if (e.key === "Escape") { setOpen(false); setValue(""); } }}
        onBlur={() => !value && setOpen(false)} placeholder="What needs doing?" className="w-full resize-none rounded-sm border-2 border-focus bg-bg p-2" />
      {err && <p role="alert" className="text-sm text-fg-danger">{err}</p>}
    </form>
  );
}
