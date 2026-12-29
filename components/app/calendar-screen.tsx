"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
  type Announcements, type CollisionDetection, type DragEndEvent, type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { WorkTypeIcon } from "@/components/ui/display";
import { Button, IconButton } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { updateWorkItem } from "@/lib/client-actions";
import { addMonths, dayLabel, longDay, monthDays, monthLabel } from "@/lib/dates";
import { FilterBar, ItemPanelSlot, ScreenHeader, matches, noFilters, type Filters } from "./screen-bits";
import type { ItemDetail, ItemView, SpaceContext } from "@/lib/data/types";

const TRAY = "tray";
const SHOWN = 3;
// under the pointer first; keyboard drags have no pointer, so use the nearest day
const collision: CollisionDetection = (args) => { const hit = pointerWithin(args); return hit.length ? hit : args.pointerCoordinates ? [] : closestCenter(args); };
/** Arrow keys jump a whole day or week. */
const byDay: KeyboardCoordinateGetter = (e, { currentCoordinates: c, context }) => {
  const cell = [...context.droppableRects.entries()].find(([id]) => id !== TRAY)?.[1];
  const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.code];
  if (!cell || !step) return;
  e.preventDefault();
  return { x: c.x + step[0] * cell.width, y: c.y + step[1] * cell.height };
};

export function CalendarScreen({ ctx, items, detail, notFoundKey, me, today }: { ctx: SpaceContext; items: ItemView[]; detail: ItemDetail | null; notFoundKey?: string; me: string; today: string }) {
  const base = `/s/${ctx.space.key}/calendar`;
  const toast = useToast();
  const [, start] = useTransition();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  // dates changed here but not yet confirmed by the server
  const [moved, setMoved] = useState<Record<string, string | null>>({});
  const [synced, setSynced] = useState(items);
  if (synced !== items) { setSynced(items); setMoved({}); }
  const canWrite = ctx.role !== "viewer";
  const selectedKey = detail?.item.key ?? notFoundKey;

  const dueOf = (i: ItemView) => (i.id in moved ? moved[i.id] : i.dueDate);
  const shown = items.filter((i) => matches(filters, me, i));
  const byDayMap = new Map<string, ItemView[]>();
  for (const i of shown) { const d = dueOf(i); if (d) byDayMap.set(d, [...(byDayMap.get(d) ?? []), i]); }
  const undated = shown.filter((i) => !dueOf(i) && i.status.category !== "done" && i.type.level >= 0);
  const days = monthDays(month);
  const byId = (id: string | number) => items.find((i) => i.id === String(id));
  const where = (id: string | number) => (id === TRAY ? "No due date" : longDay(String(id)));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: byDay, keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] } }),
  );
  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const item = byId(e.active.id);
    if (!item || !e.over) return;
    const to = e.over.id === TRAY ? null : String(e.over.id);
    if (to === dueOf(item)) return;
    setMoved((m) => ({ ...m, [item.id]: to }));
    start(async () => {
      const r = await updateWorkItem(item.id, { dueDate: to });
      if (r.ok) return toast({ tone: "success", title: to ? `${item.key} is due ${dayLabel(to)}` : `${item.key} has no due date now` });
      setMoved((m) => { const n = { ...m }; delete n[item.id]; return n; });
      toast({ tone: "error", title: `Couldn’t move ${item.key}`, body: r.error });
    });
  }
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${byId(active.id)?.key}. Arrow keys move it by a day or a week. Space drops it, Escape cancels.`,
    onDragOver: ({ over }) => (over ? where(over.id) : "Not over a day."),
    onDragEnd: ({ active, over }) => (over ? `${byId(active.id)?.key} dropped on ${where(over.id)}.` : "Dropped outside the calendar. Nothing changed."),
    onDragCancel: ({ active }) => `Cancelled. ${byId(active.id)?.key} keeps its due date.`,
  };
  const chip = (i: ItemView) => <Chip key={i.id} item={i} base={base} canDrag={canWrite} selected={i.key === selectedKey} overdue={i.status.category !== "done" && !!dueOf(i) && dueOf(i)! < today} />;
  const active = activeId ? byId(activeId) : undefined;

  return (
    <div className="flex min-h-0 flex-1">
      <div className={cn("flex min-w-0 flex-1 flex-col", selectedKey && "max-md:hidden")}>
        <ScreenHeader crumbs={[{ href: "/projects", label: "Projects" }, { href: base, label: ctx.space.name }]} title="Calendar"
          actions={<>
            <Button onClick={() => setMonth(today.slice(0, 7))} disabled={month === today.slice(0, 7)}>Today</Button>
            <IconButton label="Previous month" icon={<ChevronLeft />} onClick={() => setMonth(addMonths(month, -1))} />
            <h2 className="min-w-36 text-center font-semibold" aria-live="polite">{monthLabel(`${month}-01`)}</h2>
            <IconButton label="Next month" icon={<ChevronRight />} onClick={() => setMonth(addMonths(month, 1))} />
          </>}>
          <FilterBar filters={filters} onChange={setFilters} people={ctx.people} types={ctx.types} />
        </ScreenHeader>
        <DndContext id="calendar" sensors={sensors} collisionDetection={collision} onDragStart={(e) => setActiveId(String(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}
          accessibility={{ announcements, screenReaderInstructions: { draggable: "To change the due date, focus an item and press Space. Arrow keys move it by a day or a week, Space drops it, Escape cancels. Or open the item and edit its due date." } }}>
          <div className="flex min-h-0 flex-1 gap-4 px-4 pb-4 pt-4 sm:px-6">
            <div role="region" aria-label={`${monthLabel(`${month}-01`)} calendar`} tabIndex={0} className="min-w-0 flex-1 overflow-auto rounded-md border border-border">
              <div className="min-w-[700px]">
                <div aria-hidden className="sticky top-0 z-10 grid grid-cols-7 border-b border-border bg-surface text-sm font-semibold text-fg-muted">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} className="px-2 py-1.5">{d}</span>)}
                </div>
                <ul className="grid grid-cols-7">
                  {days.map((day) => {
                    const list = byDayMap.get(day) ?? [], all = expanded === day || list.length <= SHOWN;
                    return (
                      <Day key={day} day={day} count={list.length} today={day === today} outside={!day.startsWith(month)}>
                        {(all ? list : list.slice(0, SHOWN)).map(chip)}
                        {list.length > SHOWN && (
                          <button type="button" aria-expanded={all} onClick={() => setExpanded(all ? null : day)} className="rounded-xs px-1.5 text-left text-xs font-semibold text-fg-accent hover:underline">
                            {all ? "Show fewer" : `${list.length - SHOWN} more`}<span className="sr-only"> on {longDay(day)}</span>
                          </button>
                        )}
                      </Day>
                    );
                  })}
                </ul>
              </div>
            </div>
            <Tray count={undated.length} canWrite={canWrite} hidden={!!selectedKey}>{undated.map(chip)}</Tray>
          </div>
          <DragOverlay>{active && <div className="flex items-center gap-1.5 rounded-xs bg-bg px-1.5 py-1 text-sm shadow-card-drag"><WorkTypeIcon type={active.type.icon} size={14} /><span className="truncate">{active.summary}</span></div>}</DragOverlay>
        </DndContext>
      </div>
      <ItemPanelSlot detail={detail} notFoundKey={notFoundKey} base={base} lookup={(k) => items.find((i) => i.key === k)} />
    </div>
  );
}

function Day({ day, count, today, outside, children }: { day: string; count: number; today: boolean; outside: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  return (
    <li ref={setNodeRef} data-day={day} aria-label={`${longDay(day)}${today ? ", today" : ""}, ${count} ${count === 1 ? "item" : "items"}`}
      className={cn("flex min-h-28 min-w-0 flex-col gap-1 border-b border-r border-border p-1", outside && "bg-surface", isOver && "bg-accent-subtle outline-2 -outline-offset-2 outline-focus")}>
      <span aria-hidden className={cn("inline-flex size-6 items-center justify-center rounded-pill text-sm", today ? "bg-accent font-semibold text-on-accent" : "text-fg-muted")}>{Number(day.slice(8))}</span>
      {children}
    </li>
  );
}

function Tray({ count, canWrite, hidden, children }: { count: number; canWrite: boolean; hidden: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: TRAY });
  return (
    <section ref={setNodeRef} aria-labelledby="undated-h" className={cn("flex w-60 shrink-0 flex-col rounded-md bg-surface-sunken max-lg:hidden", hidden && "hidden", isOver && "outline-2 -outline-offset-2 outline-focus")}>
      <h2 id="undated-h" className="px-3 pt-2 text-sm font-semibold text-fg-muted">No due date ({count})</h2>
      {canWrite && <p className="px-3 text-sm text-fg-muted">Drag an item onto a day to schedule it.</p>}
      <div role="region" aria-labelledby="undated-h" tabIndex={0} className="mt-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-2">
        {count ? children : <p className="px-1 text-sm text-fg-muted">Every open item has a due date.</p>}
      </div>
    </section>
  );
}

function Chip({ item, base, canDrag, selected, overdue }: { item: ItemView; base: string; canDrag: boolean; selected: boolean; overdue: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: item.id, disabled: !canDrag });
  const done = item.status.category === "done";
  return (
    <div ref={setNodeRef} {...(canDrag ? listeners : {})} className={cn("shrink-0", isDragging && "opacity-40")}>
      <Link href={`${base}?item=${item.key}`} scroll={false} title={`${item.key} ${item.summary}`} aria-current={selected || undefined} aria-describedby={canDrag ? attributes["aria-describedby"] : undefined}
        className={cn("flex items-center gap-1.5 rounded-xs border px-1.5 py-0.5 text-sm", overdue ? "border-danger bg-danger-subtle text-fg-danger" : "border-border bg-bg text-fg hover:bg-surface-hover", selected && "outline-2 outline-focus")}>
        <WorkTypeIcon type={item.type.icon} size={14} />
        <span className="sr-only">{item.key}{overdue ? ", overdue" : done ? ", done" : ""}</span>
        <span className={cn("truncate", done && "text-fg-muted line-through")}>{item.summary}</span>
      </Link>
    </div>
  );
}
