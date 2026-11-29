"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Check, ChevronDown, ChevronRight, Search, X } from "lucide-react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { cn } from "@/lib/cn";
import { Avatar, PriorityIcon, Skeleton, StatusLozenge, WorkTypeIcon, type WorkTypeKey as WorkTypeIconKey } from "@/components/ui/display";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Modal, Select } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { ItemDetailView } from "./item-detail";
import { completeSprint, getSprintSummary, startSprint, updateSprint } from "@/lib/client-actions";
import { ymd } from "@/lib/format";

const addDays = (isoDay: string, n: number) => { const d = new Date(isoDay + "T00:00:00"); d.setDate(d.getDate() + n); return ymd(d); };
import type { ItemDetail, ItemView, Sprint, SprintSummary, User } from "@/lib/data/types";

export function ScreenHeader({ crumbs, title, actions, children }: { crumbs: { href: string; label: string }[]; title: string; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="shrink-0 px-4 pt-4 sm:px-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm text-fg-muted">
        {crumbs.map((c, i) => (
          <span key={c.href} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="size-3.5" aria-hidden />}
            <Link href={c.href} className="hover:underline">{c.label}</Link>
          </span>
        ))}
      </nav>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 truncate text-lg font-semibold">{title}</h1>
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </div>
      {children}
    </div>
  );
}

/** Text, people, work type and "only mine" filters, shared by board, backlog and list. */
export type Filters = { text: string; people: string[]; mine: boolean; types: string[] };
export const noFilters: Filters = { text: "", people: [], mine: false, types: [] };
export function FilterBar({ filters, onChange, people, types = [], extra }: {
  filters: Filters; onChange: (f: Filters) => void; people: User[]; types?: { id: string; name: string; icon: WorkTypeIconKey }[]; extra?: React.ReactNode;
}) {
  const active = filters.text || filters.people.length || filters.mine || filters.types.length;
  const typeLabel = filters.types.length === 0 ? "Type" : filters.types.length === 1 ? types.find((t) => t.id === filters.types[0])?.name ?? "Type" : `Type: ${filters.types.length}`;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
      <div className="relative w-full sm:w-56">
        <Search className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
        <Input aria-label="Filter by text" placeholder="Filter items" value={filters.text} onChange={(e) => onChange({ ...filters, text: e.target.value })} className="pl-7" />
      </div>
      <div className="flex items-center -space-x-1" role="group" aria-label="Filter by person">
        {people.map((p) => {
          const on = filters.people.includes(p.id);
          return (
            <button key={p.id} type="button" aria-pressed={on} title={p.displayName} aria-label={`Show ${p.displayName}'s items`}
              onClick={() => onChange({ ...filters, people: on ? filters.people.filter((x) => x !== p.id) : [...filters.people, p.id] })}
              className={cn("rounded-pill transition-transform transition-fast hover:z-10 hover:-translate-y-0.5", on && "z-10 ring-2 ring-accent")}>
              <Avatar name={p.displayName} size={32} />
            </button>
          );
        })}
      </div>
      {types.length > 1 && (
        <Menu.Root>
          <Menu.Trigger asChild>
            <Button variant="ghost" selected={filters.types.length > 0} aria-label={filters.types.length ? `Filter by type, ${filters.types.length} selected` : "Filter by type"}>
              {typeLabel} <ChevronDown className="size-4" aria-hidden />
            </Button>
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content align="start" sideOffset={4} className="z-(--z-dropdown) min-w-48 rounded-md bg-surface-overlay py-1 shadow-pop">
              {types.map((t) => {
                const on = filters.types.includes(t.id);
                return (
                  <Menu.CheckboxItem key={t.id} checked={on} onSelect={(e) => e.preventDefault()}
                    onCheckedChange={(c) => onChange({ ...filters, types: c ? [...filters.types, t.id] : filters.types.filter((x) => x !== t.id) })}
                    className="flex h-8 cursor-default items-center gap-2 px-3 text-base outline-none data-[highlighted]:bg-surface-hover">
                    <span className="flex size-4 items-center justify-center">{on && <Check className="size-4 text-fg-accent" aria-hidden />}</span>
                    <WorkTypeIcon type={t.icon} /> {t.name}
                  </Menu.CheckboxItem>
                );
              })}
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      )}
      <Button variant="ghost" selected={filters.mine} aria-pressed={filters.mine} onClick={() => onChange({ ...filters, mine: !filters.mine })}>Only my items</Button>
      {extra}
      {active ? <Button variant="link" onClick={() => onChange(noFilters)}>Clear filters</Button> : null}
      <span className="sr-only" aria-live="polite">{active ? "Filters applied" : ""}</span>
    </div>
  );
}
export function matches(f: Filters, me: string, it: { summary: string; key: string; assigneeId: string | null; labels: string[]; typeId: string }) {
  if (f.mine && it.assigneeId !== me) return false;
  if (f.types.length && !f.types.includes(it.typeId)) return false;
  if (f.people.length && !f.people.includes(it.assigneeId ?? "")) return false;
  if (f.text) { const t = f.text.toLowerCase(); if (!`${it.key} ${it.summary} ${it.labels.join(" ")}`.toLowerCase().includes(t)) return false; }
  return true;
}

/**
 * Instant open: when someone clicks an item link on this screen, show what we already know about it
 * (summary, type, status, assignee, priority) right away, while the full item loads from the server.
 * Returns the key being opened, or null once the server's answer for it has arrived.
 */
export function usePendingItem(base: string, arrivedKey: string | undefined) {
  const [pending, setPending] = useState<string | null>(null);
  if (pending && arrivedKey === pending) setPending(null);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname !== base) return;
      setPending(u.searchParams.get("item"));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [base]);
  // if the navigation never lands (offline, error page), stop showing the preview
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setPending(null), 8000);
    return () => clearTimeout(t);
  }, [pending]);
  return pending;
}

/**
 * The panel's place on a screen. Owns the instant-open state itself, so opening an item
 * re-renders only the panel, not every card on the board.
 */
export function ItemPanelSlot({ detail, notFoundKey, base, lookup }: {
  detail: ItemDetail | null; notFoundKey?: string; base: string; lookup: (key: string) => ItemView | undefined;
}) {
  const arrived = detail?.item.key ?? notFoundKey;
  const pending = usePendingItem(base, arrived);
  if (!pending && !arrived) return null;
  return (
    <div className={cn("relative w-full shrink-0 md:w-panel-width", pending && !arrived && "max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:top-topbar-height")}>
      <ItemPanel detail={detail} notFoundKey={notFoundKey} closeHref={base} pending={pending} preview={pending ? lookup(pending) : undefined} />
    </div>
  );
}

/** Right-hand work item panel. Non-modal: the screen behind stays usable; Esc closes. */
export function ItemPanel({ detail, notFoundKey, closeHref, pending, preview }: {
  detail: ItemDetail | null; notFoundKey?: string; closeHref: string;
  /** key being opened, and what the screen already knows about it */
  pending?: string | null; preview?: ItemView;
}) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector("[role=dialog][data-state=open], [role=menu], [role=listbox]")) return;
      const t = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA"].includes(t.tagName)) return;
      router.push(closeHref, { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeHref, router]);
  if (pending && pending !== detail?.item.key) {
    return (
      <section aria-label={`${pending} details`} aria-busy="true"
        className="absolute inset-y-0 right-0 z-(--z-panel) flex w-full flex-col border-l border-border bg-surface-overlay shadow-pop md:w-panel-width">
        <div className="flex h-12 shrink-0 items-center gap-1.5 border-b border-border px-3 text-sm text-fg-muted">
          {preview && <WorkTypeIcon type={preview.type.icon} size={14} />}<span className="font-mono text-xs text-fg">{pending}</span>
          <Link href={closeHref} scroll={false} aria-label="Close" className="ml-auto inline-flex size-7 items-center justify-center rounded-sm hover:bg-surface-hover hover:text-fg"><X className="size-4" aria-hidden /></Link>
        </div>
        <div className="flex flex-col gap-4 p-3">
          {preview ? (
            <>
              <p className="px-2 text-lg font-semibold text-fg">{preview.summary}</p>
              <div className="flex flex-wrap items-center gap-3 px-2">
                <StatusLozenge name={preview.status.name} category={preview.status.category} />
                <PriorityIcon priority={preview.priority} />
                <span className="flex items-center gap-2 text-sm"><Avatar name={preview.assignee?.displayName} size={20} />{preview.assignee?.displayName ?? "Unassigned"}</span>
              </div>
            </>
          ) : <Skeleton className="mx-2 h-6 w-3/4" />}
          <Skeleton className="mx-2 h-4 w-1/2" /><Skeleton className="mx-2 h-24" /><Skeleton className="mx-2 h-4 w-2/3" />
          <span className="sr-only" role="status">Loading {pending}</span>
        </div>
      </section>
    );
  }
  if (!detail && !notFoundKey) return null;
  return (
    <section
      aria-label={detail ? `${detail.item.key} details` : "Item not found"}
      className="absolute inset-y-0 right-0 z-(--z-panel) flex w-full flex-col border-l border-border bg-surface-overlay shadow-pop md:w-panel-width"
    >
      {detail ? <ItemDetailView key={detail.item.id} detail={detail} variant="panel" closeHref={closeHref} /> : (
        <div className="flex flex-col items-center gap-3 p-8 text-center">
          <p className="font-semibold">{notFoundKey} doesn’t exist or was deleted.</p>
          <Link href={closeHref} scroll={false} className="text-fg-accent hover:underline">Close</Link>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- S08 start sprint
export function StartSprintModal({ sprint, open, onOpenChange, itemCount, points }: { sprint: Sprint; open: boolean; onOpenChange: (o: boolean) => void; itemCount: number; points: number }) {
  const toast = useToast();
  const [name, setName] = useState(sprint.name);
  const [goal, setGoal] = useState(sprint.goal ?? "");
  const [weeks, setWeeks] = useState("2");
  const [start, setStart] = useState(() => ymd(new Date()));
  const [customEnd, setCustomEnd] = useState("");
  const [error, setError] = useState<string>();
  const [pending, run] = useTransition();
  const end = weeks === "custom" ? customEnd || addDays(start, 14) : addDays(start, Number(weeks) * 7);
  const endErr = end <= start ? "The end date must be after the start date." : undefined;
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={`Start ${sprint.name}`} description={`${itemCount} ${itemCount === 1 ? "item" : "items"} · ${points} story points planned`}
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" type="submit" form="start-sprint" loading={pending} disabled={!!endErr || !name.trim()}>Start sprint</Button></>}>
      <form id="start-sprint" className="flex flex-col gap-4" onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          // dates are calendar days in the user's zone, stored as instants (start of start day, end of end day)
          const r = await startSprint(sprint.id, { name, goal: goal || null, startAt: new Date(start + "T00:00:00").toISOString(), endAt: new Date(end + "T23:59:59").toISOString() });
          if (!r.ok) setError(r.error); else { onOpenChange(false); toast({ tone: "success", title: `${name} started`, body: "The board now shows this sprint." }); }
        });
      }}>
        <Field label="Sprint name" required>{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />}</Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Duration">{(p) => <Select id={p.id} label="Duration" value={weeks} onValueChange={setWeeks} options={[{ value: "1", label: "1 week" }, { value: "2", label: "2 weeks" }, { value: "3", label: "3 weeks" }, { value: "4", label: "4 weeks" }, { value: "custom", label: "Custom" }]} />}</Field>
          <Field label="Start date">{(p) => <Input {...p} type="date" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
          <Field label="End date" error={endErr}>{(p) => <Input {...p} type="date" value={end} onChange={(e) => { setWeeks("custom"); setCustomEnd(e.target.value); }} />}</Field>
        </div>
        <Field label="Sprint goal" help="One sentence the team can check the sprint against.">{(p) => <Textarea {...p} rows={2} value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={500} />}</Field>
        {error && <p role="alert" className="rounded-sm bg-danger-subtle px-3 py-2 text-fg-danger">{error}</p>}
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- edit sprint (name, goal)
export function EditSprintModal({ sprint, open, onOpenChange }: { sprint: Sprint; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [name, setName] = useState(sprint.name);
  const [goal, setGoal] = useState(sprint.goal ?? "");
  const [error, setError] = useState<string>();
  const [pending, run] = useTransition();
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Edit sprint" size="sm"
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" type="submit" form="edit-sprint" loading={pending}>Save</Button></>}>
      <form id="edit-sprint" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await updateSprint(sprint.id, { name, goal: goal || null }); if (!r.ok) setError(r.error); else onOpenChange(false); }); }}>
        <Field label="Sprint name" required error={error}>{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />}</Field>
        <Field label="Sprint goal">{(p) => <Textarea {...p} rows={2} value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={500} />}</Field>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- S09 complete sprint
export function CompleteSprintModal({ sprint, futureSprints, open, onOpenChange }: { sprint: Sprint; futureSprints: Sprint[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const toast = useToast();
  const router = useRouter();
  const [summary, setSummary] = useState<SprintSummary | null>(null);
  const [loadErr, setLoadErr] = useState<string>();
  const [dest, setDest] = useState(futureSprints[0]?.id ?? "new");
  const [error, setError] = useState<string>();
  const [pending, run] = useTransition();
  // the modal is mounted only while open, so load the counts once on mount
  useEffect(() => {
    let live = true;
    getSprintSummary(sprint.id).then((r) => { if (live) { if (r.ok) setSummary(r.data); else setLoadErr(r.error); } });
    return () => { live = false; };
  }, [sprint.id]);
  const blocked = !!summary?.blockers.length;
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={`Complete ${sprint.name}`}
      description={summary ? `${summary.done} ${summary.done === 1 ? "item is" : "items are"} done and ${summary.open} ${summary.open === 1 ? "is" : "are"} still open.` : undefined}
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" type="submit" form="complete-sprint" loading={pending} disabled={!summary || blocked}>Complete sprint</Button></>}>
      <form id="complete-sprint" className="flex flex-col gap-4" onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const r = await completeSprint(sprint.id, summary?.open ? dest : "backlog");
          if (!r.ok) return setError(r.error);
          const d = r.data as { completed: number; carriedOver: number; destination: string };
          onOpenChange(false);
          toast({ tone: "success", title: `${sprint.name} completed`, body: `${d.completed} done. ${d.carriedOver ? `${d.carriedOver} open ${d.carriedOver === 1 ? "item" : "items"} moved to ${d.destination}.` : "Nothing left over."}`,
            action: { label: "See the sprint report", onClick: () => router.push(`${location.pathname.replace(/\/(board|backlog)$/, "")}/reports?sprint=${sprint.id}`) } });
        });
      }}>
        {!summary && !loadErr && <p className="text-fg-muted" role="status">Counting items…</p>}
        {loadErr && <p role="alert" className="text-fg-danger">{loadErr}</p>}
        {summary && (
          <>
            <p className="text-fg-muted">An item counts as done when its status is in the Done group. Items in any other status are open.</p>
            {blocked ? (
              <div role="alert" className="rounded-sm bg-danger-subtle px-3 py-2 text-fg-danger">
                These done items still have open sub-tasks: <strong>{summary.blockers.join(", ")}</strong>. Finish the sub-tasks or reopen the items, then try again.
              </div>
            ) : summary.open > 0 ? (
              <Field label="Move open items to">{(p) => (
                <Select id={p.id} label="Move open items to" value={dest} onValueChange={setDest}
                  options={[...futureSprints.map((s) => ({ value: s.id, label: s.name })), { value: "new", label: "A new sprint" }, { value: "backlog", label: "Backlog" }]} />
              )}</Field>
            ) : <p className="rounded-sm bg-success-subtle px-3 py-2 text-fg-success">Everything in this sprint is done.</p>}
          </>
        )}
        {error && <p role="alert" className="rounded-sm bg-danger-subtle px-3 py-2 text-fg-danger">{error}</p>}
      </form>
    </Modal>
  );
}
