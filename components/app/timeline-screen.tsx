"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { GanttChart, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { EmptyState, WorkTypeIcon } from "@/components/ui/display";
import { Button, IconButton } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Modal, Select } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { addLink, removeLink, updateWorkItem } from "@/lib/client-actions";
import { addDays, dayLabel, diffDays, mondayOf, shortMonth } from "@/lib/dates";
import { ItemPanelSlot, ScreenHeader } from "./screen-bits";
import type { EpicLink } from "@/lib/data/pg";
import type { ItemDetail, ItemView, SpaceContext } from "@/lib/data/types";

type Range = { from: string; to: string };
type Mode = "move" | "start" | "end";
const ROW = 44, HEAD = 32, LIMIT = 730;
const PX = { weeks: 20, months: 6 } as const;
/** An epic with only one of its dates shows as a single day. */
const rangeOf = (e: ItemView): Range | null => (e.startDate || e.dueDate ? { from: e.startDate ?? e.dueDate!, to: e.dueDate ?? e.startDate! } : null);
const shift = (r: Range, mode: Mode, n: number): Range =>
  mode === "move" ? { from: addDays(r.from, n), to: addDays(r.to, n) }
  : mode === "start" ? { ...r, from: addDays(r.from, Math.min(n, diffDays(r.from, r.to))) }
  : { ...r, to: addDays(r.to, Math.max(n, diffDays(r.to, r.from))) };

export function TimelineScreen({ ctx, epics, links, detail, notFoundKey, today }: { ctx: SpaceContext; epics: ItemView[]; links: EpicLink[]; detail: ItemDetail | null; notFoundKey?: string; today: string }) {
  const base = `/s/${ctx.space.key}/timeline`;
  const toast = useToast();
  const [, start] = useTransition();
  const canWrite = ctx.role !== "viewer";
  const selectedKey = detail?.item.key ?? notFoundKey;
  const [zoom, setZoom] = useState<keyof typeof PX>("weeks");
  const px = PX[zoom];
  const [editing, setEditing] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; mode: Mode; x: number; days: number } | null>(null);
  const [wire, setWire] = useState<{ id: string; x: number; y: number } | null>(null);
  const dragged = useRef(false); // a drag ends with a click event; don't open the dialog for it
  const scroller = useRef<HTMLDivElement>(null), tracks = useRef<SVGSVGElement>(null);
  // dates changed here but not yet confirmed by the server
  const [moved, setMoved] = useState<Record<string, Range>>({});
  const [synced, setSynced] = useState(epics);
  if (synced !== epics) { setSynced(epics); setMoved({}); }

  const saved = (e: ItemView) => moved[e.id] ?? rangeOf(e);
  const live = (e: ItemView) => { const r = saved(e); return r && drag?.id === e.id ? shift(r, drag.mode, drag.days) : r; };

  const ranges = epics.map(saved).filter((r): r is Range => !!r);
  const lo = addDays(today, -LIMIT), hi = addDays(today, LIMIT);
  const min = ranges.reduce((a, r) => (r.from < a ? r.from : a), today), max = ranges.reduce((a, r) => (r.to > a ? r.to : a), addDays(today, 84));
  const first = mondayOf(addDays(min < lo ? lo : min, -14)), total = diffDays(first, addDays(max > hi ? hi : max, 28));
  const width = total * px;
  const x = (day: string) => diffDays(first, day) * px;
  const ticks: { day: string; label: string }[] = [];
  if (zoom === "weeks") for (let i = 0; i < total; i += 7) { const day = addDays(first, i); ticks.push({ day, label: dayLabel(day) }); }
  else for (let i = 0; i < total; i++) { const day = addDays(first, i); if (day.endsWith("-01")) ticks.push({ day, label: shortMonth(day) }); }

  const todayX = x(today);
  useEffect(() => { if (scroller.current) scroller.current.scrollLeft = Math.max(0, todayX - 14 * px); /* open on today; later date changes must not move the view */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);

  function save(epic: ItemView, r: Range | { from: string | null; to: string | null }) {
    if (r.from && r.to) setMoved((m) => ({ ...m, [epic.id]: r as Range }));
    start(async () => {
      const res = await updateWorkItem(epic.id, { startDate: r.from, dueDate: r.to });
      if (res.ok) return toast({ tone: "success", title: r.from && r.to ? `${epic.key}: ${dayLabel(r.from)} – ${dayLabel(r.to)}` : `${epic.key} dates updated` });
      setMoved((m) => { const n = { ...m }; delete n[epic.id]; return n; });
      toast({ tone: "error", title: `Couldn’t change ${epic.key}`, body: res.error });
    });
  }
  /** `first` has to finish before `then` starts. */
  function connect(firstId: string, thenId: string) {
    const a = epics.find((e) => e.id === firstId), b = epics.find((e) => e.id === thenId);
    if (!a || !b || a === b) return;
    const seen = new Set<string>(), reaches = (id: string): boolean => id === firstId || (!seen.has(id) && !!seen.add(id) && links.some((l) => l.sourceId === id && reaches(l.targetId)));
    if (reaches(thenId)) return toast({ tone: "error", title: "That would go round in a circle", body: `${a.key} already waits for ${b.key}, directly or through another epic.` });
    start(async () => {
      const r = await addLink(a.id, "blocks", b.key);
      toast(r.ok ? { tone: "success", title: `${b.key} now waits for ${a.key}` } : { tone: "error", title: "Couldn’t link those epics", body: r.error });
    });
  }
  const unlink = (id: string) => start(async () => { const r = await removeLink(id); if (!r.ok) toast({ tone: "error", title: "Couldn’t remove the dependency", body: r.error }); });
  const local = (e: React.PointerEvent) => { const b = tracks.current!.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };

  const crumbs = [{ href: "/projects", label: "Projects" }, { href: base, label: ctx.space.name }];
  const editingEpic = epics.find((e) => e.id === editing);
  const at = new Map(epics.map((e, i) => { const r = live(e); return [e.id, r && { from: x(r.from), to: x(r.to) + px, y: i * ROW + ROW / 2, r }] as const; }));

  return (
    <div className="flex min-h-0 flex-1">
      <div className={cn("flex min-w-0 flex-1 flex-col", selectedKey && "max-md:hidden")}>
        <ScreenHeader crumbs={crumbs} title="Timeline"
          actions={epics.length > 0 && <div role="group" aria-label="Zoom" className="flex gap-1">{(["weeks", "months"] as const).map((z) => <Button key={z} variant="ghost" selected={zoom === z} aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z === "weeks" ? "Weeks" : "Months"}</Button>)}</div>}>
          {epics.length > 0 && canWrite && <p className="mt-1 text-sm text-fg-muted">Drag a bar to move it, or its ends to change the dates. Drag the dot after a bar onto another epic to make that epic wait for it.</p>}
        </ScreenHeader>
        {epics.length === 0 ? (
          <div className="flex flex-1 items-center justify-center"><EmptyState icon={<GanttChart />} title="No epics yet" body="Epics are the big pieces of work. Create one (press C and pick Epic) and plan it here." /></div>
        ) : (
          <div className="min-h-0 flex-1 px-4 pb-4 pt-4 sm:px-6">
            <div ref={scroller} role="region" aria-label="Epics timeline" tabIndex={0} className="max-h-full overflow-auto rounded-md border border-border [--names:9rem] sm:[--names:17rem]">
              <div className="relative" style={{ width: `calc(var(--names) + ${width}px)` }}>
                <div className="sticky top-0 z-30 flex border-b border-border bg-surface text-sm text-fg-muted" style={{ height: HEAD }}>
                  <span className="sticky left-0 z-10 flex w-(--names) shrink-0 items-center border-r border-border bg-surface px-3 font-semibold">Epic</span>
                  <span aria-hidden className="relative flex-1 overflow-hidden">{ticks.map((t) => <span key={t.day} className="absolute top-1.5 whitespace-nowrap pl-1.5 text-xs" style={{ left: x(t.day) }}>{t.label}</span>)}</span>
                </div>
                <div aria-hidden className="pointer-events-none absolute bottom-0 left-(--names) overflow-hidden" style={{ top: HEAD, width }}>
                  {ticks.map((t) => <span key={t.day} className="absolute inset-y-0 w-px bg-border" style={{ left: x(t.day) }} />)}
                  <span className="absolute inset-y-0 w-0.5 bg-danger" style={{ left: todayX }} />
                </div>
                <svg ref={tracks} aria-hidden width={width} height={epics.length * ROW} className="pointer-events-none absolute left-(--names) z-10 overflow-hidden" style={{ top: HEAD }}>
                  <defs>{["ok", "late"].map((k) => <marker key={k} id={`tl-${k}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" className={k === "ok" ? "fill-fg-muted" : "fill-danger"} /></marker>)}</defs>
                  {links.map((l) => {
                    const a = at.get(l.sourceId), b = at.get(l.targetId);
                    if (!a || !b) return null;
                    const late = b.r.from <= a.r.to, bend = Math.max(16, Math.abs(b.from - a.to) / 2);
                    return <path key={l.id} d={`M${a.to} ${a.y} C${a.to + bend} ${a.y} ${b.from - bend} ${b.y} ${b.from - 1} ${b.y}`} fill="none" strokeWidth={1.5} strokeDasharray={late ? "4 3" : undefined} className={late ? "stroke-danger" : "stroke-fg-muted"} markerEnd={`url(#tl-${late ? "late" : "ok"})`} />;
                  })}
                  {wire && at.get(wire.id) && <line x1={at.get(wire.id)!.to} y1={at.get(wire.id)!.y} x2={wire.x} y2={wire.y} strokeWidth={2} className="stroke-focus" />}
                </svg>
                <ul>
                  {epics.map((e) => {
                    const r = live(e), waits = links.filter((l) => l.targetId === e.id).map((l) => epics.find((o) => o.id === l.sourceId)).filter((o): o is ItemView => !!o);
                    const late = r && waits.filter((o) => { const w = live(o); return w && r.from <= w.to; });
                    const text = r ? `${dayLabel(r.from)} – ${dayLabel(r.to)}` : "";
                    return (
                      <li key={e.id} data-epic={e.id} className="flex border-b border-border last:border-0" style={{ height: ROW }}>
                        <div className="sticky left-0 z-20 flex w-(--names) shrink-0 items-center gap-2 border-r border-border bg-bg px-3">
                          <WorkTypeIcon type="epic" />
                          <Link href={`${base}?item=${e.key}`} scroll={false} title={`${e.key} ${e.summary}`} aria-current={e.key === selectedKey || undefined} className="min-w-0 flex-1 truncate hover:underline"><span className="mr-1.5 font-mono text-xs text-fg-muted max-sm:sr-only">{e.key}</span>{e.summary}</Link>
                          {e.childCount > 0 && <span role="img" aria-label={`${e.childDone} of ${e.childCount} items done`} className="shrink-0 text-xs text-fg-muted max-sm:hidden">{e.childDone}/{e.childCount}</span>}
                          {!r && canWrite && <IconButton label={`Set dates for ${e.key}`} icon={<Plus />} size="sm" onClick={() => setEditing(e.id)} />}
                        </div>
                        <div className="relative flex-1 overflow-hidden">
                          {r && (
                            <>
                              <button type="button" disabled={!canWrite} title={`${text}${late?.length ? `. Starts before ${late.map((o) => o.key).join(", ")} is finished` : ""}`}
                                aria-label={`${e.key}, ${text}${waits.length ? `, waits for ${waits.map((o) => o.key).join(", ")}` : ""}${late?.length ? ", starts too early" : ""}${canWrite ? ". Edit dates and dependencies" : ""}`}
                                onClick={() => { if (!dragged.current) setEditing(e.id); dragged.current = false; }}
                                onPointerDown={(ev) => {
                                  dragged.current = false;
                                  if (!canWrite || ev.button !== 0) return;
                                  ev.currentTarget.setPointerCapture(ev.pointerId);
                                  setDrag({ id: e.id, mode: ((ev.target as HTMLElement).dataset.mode as Mode) ?? "move", x: ev.clientX, days: 0 });
                                }}
                                onPointerMove={(ev) => {
                                  if (drag?.id !== e.id) return;
                                  if (Math.abs(ev.clientX - drag.x) > 4) dragged.current = true;
                                  const days = Math.round((ev.clientX - drag.x) / px);
                                  if (days !== drag.days) setDrag({ ...drag, days });
                                }}
                                onPointerUp={() => { const before = saved(e); if (drag?.id === e.id && before && (r.from !== before.from || r.to !== before.to)) save(e, r); setDrag(null); }}
                                onPointerCancel={() => setDrag(null)}
                                className={cn("absolute top-2.5 h-6 touch-none overflow-hidden rounded-sm border border-accent bg-accent-subtle", canWrite && "cursor-grab active:cursor-grabbing", drag?.id === e.id && "shadow-card-drag")}
                                style={{ left: x(r.from), width: x(r.to) + px - x(r.from) }}>
                                <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 bg-accent" style={{ width: `${e.childCount ? (e.childDone / e.childCount) * 100 : 0}%` }} />
                                {canWrite && <><span aria-hidden data-mode="start" className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize" /><span aria-hidden data-mode="end" className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize" /></>}
                              </button>
                              {canWrite && <span aria-hidden data-wire={e.key} title="Drag onto the epic that has to wait" className="absolute top-3.5 z-20 flex size-4 cursor-crosshair touch-none items-center justify-center" style={{ left: x(r.to) + px + 1 }}
                                onPointerDown={(ev) => { if (ev.button !== 0) return; ev.preventDefault(); ev.currentTarget.setPointerCapture(ev.pointerId); setWire({ id: e.id, ...local(ev) }); }}
                                onPointerMove={(ev) => { if (wire) setWire({ id: e.id, ...local(ev) }); }}
                                onPointerUp={(ev) => {
                                  if (!wire) return;
                                  setWire(null);
                                  const over = (document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-epic]") as HTMLElement | null)?.dataset.epic;
                                  if (over && over !== e.id) connect(e.id, over);
                                }}
                                onPointerCancel={() => setWire(null)}><span className="size-2 rounded-pill border-2 border-accent bg-bg" /></span>}
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
      <ItemPanelSlot detail={detail} notFoundKey={notFoundKey} base={base} lookup={(k) => epics.find((i) => i.key === k)} />
      {editingEpic && <EpicDialog key={editingEpic.id} epic={editingEpic} epics={epics} links={links} today={today} onClose={() => setEditing(null)} onSave={(r) => { save(editingEpic, r); setEditing(null); }} onConnect={connect} onUnlink={unlink} />}
    </div>
  );
}

const NONE = "none";
function EpicDialog({ epic, epics, links, today, onClose, onSave, onConnect, onUnlink }: {
  epic: ItemView; epics: ItemView[]; links: EpicLink[]; today: string; onClose: () => void; onSave: (r: { from: string | null; to: string | null }) => void;
  onConnect: (firstId: string, thenId: string) => void; onUnlink: (linkId: string) => void;
}) {
  const fresh = !epic.startDate && !epic.dueDate;
  const [from, setFrom] = useState(epic.startDate ?? (fresh ? today : ""));
  const [to, setTo] = useState(epic.dueDate ?? (fresh ? addDays(today, 13) : ""));
  const [err, setErr] = useState<string>();
  const waits = links.filter((l) => l.targetId === epic.id);
  const others = epics.filter((e) => e.id !== epic.id && !waits.some((l) => l.sourceId === e.id));
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`${epic.key} dates`} description={epic.summary}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="epic-dates" variant="primary">Save dates</Button></>}>
      <form id="epic-dates" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (from && to && from > to) return setErr("The start date has to be on or before the due date."); onSave({ from: from || null, to: to || null }); }}>
        <Field label="Start date" error={err}>{(p) => <Input {...p} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
        <Field label="Due date">{(p) => <Input {...p} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
      </form>
      <section aria-labelledby="waits-h" className="mt-5">
        <h3 id="waits-h" className="text-sm font-semibold text-fg-muted">Waits for</h3>
        {waits.length === 0 ? <p className="mt-1 text-fg-muted">Nothing. This epic can start any time.</p> : (
          <ul className="mt-1 rounded-sm border border-border">
            {waits.map((l) => { const e = epics.find((x) => x.id === l.sourceId); return e && (
              <li key={l.id} className="flex h-10 items-center gap-2 border-b border-border px-2 last:border-0"><WorkTypeIcon type="epic" /><span className="min-w-0 flex-1 truncate">{e.key} {e.summary}</span><IconButton label={`Stop waiting for ${e.key}`} icon={<Trash2 />} size="sm" onClick={() => onUnlink(l.id)} /></li>
            ); })}
          </ul>
        )}
        {others.length > 0 && <div className="mt-2"><Select label="Add an epic to wait for" value={NONE} onValueChange={(v) => v !== NONE && onConnect(v, epic.id)} options={[{ value: NONE, label: "Add an epic to wait for" }, ...others.map((e) => ({ value: e.id, label: `${e.key} ${e.summary}` }))]} /></div>}
      </section>
    </Modal>
  );
}
