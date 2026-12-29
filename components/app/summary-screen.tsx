"use client";
import Link from "next/link";
import { CalendarCheck2, LayoutGrid } from "lucide-react";
import { cn } from "@/lib/cn";
import { Avatar, EmptyState, StatusLozenge, WorkTypeIcon } from "@/components/ui/display";
import { RelTime } from "@/components/ui/time";
import { addDays, dayLabel } from "@/lib/dates";
import { ScreenHeader } from "./screen-bits";
import type { ActivityEntry } from "@/lib/data/pg";
import type { ItemView, SpaceContext } from "@/lib/data/types";

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const verbs: Record<string, string> = {
  created: "created", deleted: "deleted", restored: "restored", description: "updated the description of", assignee: "changed the assignee of", sprint: "changed the sprint of",
  points: "changed the points on", summary: "renamed", parent: "changed the parent of", priority: "changed the priority of", due_date: "changed the due date of",
};

function Tile({ label, value, sub, alert }: { label: string; value: number; sub: string; alert?: boolean }) {
  return (
    <div className="rounded-md border border-border p-4">
      <p className="text-sm text-fg-muted">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold tabular-nums", alert && "text-fg-danger")}>{value}</p>
      <p className="mt-0.5 text-sm text-fg-muted">{sub}</p>
    </div>
  );
}
/** One measure, one hue: the length says how many, the text says exactly. */
function Bars({ rows }: { rows: { key: string; label: React.ReactNode; name: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.n)), total = rows.reduce((a, r) => a + r.n, 0);
  return (
    <ul className="mt-3 flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.key} title={`${r.name}: ${r.n} of ${total}`} className="grid grid-cols-[minmax(0,9.5rem)_1fr_2rem] items-center gap-3">
          <span className="flex min-w-0 items-center gap-2">{r.label}</span>
          <span aria-hidden className="h-3"><span className="block h-full rounded-r-xs bg-chart-1" style={{ width: `${(r.n / max) * 100}%` }} /></span>
          <span className="text-right tabular-nums">{r.n}</span>
        </li>
      ))}
    </ul>
  );
}

export function SummaryScreen({ ctx, items, activity, today, weekAgo }: { ctx: SpaceContext; items: ItemView[]; activity: ActivityEntry[]; today: string; weekAgo: string }) {
  const base = `/s/${ctx.space.key}`;
  const crumbs = [{ href: "/projects", label: "Projects" }, { href: base, label: ctx.space.name }];
  if (!items.length)
    return <div className="flex flex-1 flex-col"><ScreenHeader crumbs={crumbs} title="Summary" /><div className="flex flex-1 items-center justify-center"><EmptyState icon={<LayoutGrid />} title="Nothing to sum up yet" body="Press C or use Create to add the first item." /></div></div>;

  const open = items.filter((i) => i.status.category !== "done");
  const finished = items.filter((i) => i.resolvedAt && i.resolvedAt >= weekAgo).length;
  const added = items.filter((i) => i.createdAt >= weekAgo).length;
  const soon = addDays(today, 7);
  const due = open.filter((i) => i.dueDate && i.dueDate <= soon).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  const overdue = due.filter((i) => i.dueDate! < today).length;
  const people = [...ctx.people.map((p) => ({ id: p.id as string | null, name: p.displayName })), { id: null, name: "Unassigned" }]
    .map((p) => ({ ...p, n: open.filter((i) => i.assigneeId === p.id).length })).filter((p) => p.n).sort((a, b) => b.n - a.n);
  const gone = open.filter((i) => i.assigneeId && !ctx.people.some((p) => p.id === i.assigneeId)).length;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <ScreenHeader crumbs={crumbs} title="Summary" />
      <div className="flex flex-col gap-8 px-4 py-6 sm:px-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Open" value={open.length} sub={`of ${plural(items.length, "item")}`} />
          <Tile label="Finished" value={finished} sub="in the last 7 days" />
          <Tile label="Added" value={added} sub="in the last 7 days" />
          <Tile label="Overdue" value={overdue} sub={`${due.length - overdue} due in the next 7 days`} alert={overdue > 0} />
        </div>
        <div className="grid gap-8 lg:grid-cols-2">
          <section aria-labelledby="sum-status" className="min-w-0">
            <h2 id="sum-status" className="text-md font-semibold">Work by status</h2>
            <Bars rows={ctx.statuses.map((s) => ({ key: s.id, name: s.name, label: <StatusLozenge name={s.name} category={s.category} />, n: items.filter((i) => i.statusId === s.id).length }))} />
          </section>
          <section aria-labelledby="sum-people" className="min-w-0">
            <h2 id="sum-people" className="text-md font-semibold">Open work by person</h2>
            {open.length === 0 ? <p className="mt-3 text-fg-subtle">Everything is done.</p>
              : <Bars rows={[...people, ...(gone ? [{ id: "gone", name: "Former members", n: gone }] : [])].map((p) => ({ key: p.id ?? "none", name: p.name, n: p.n, label: <><Avatar name={p.id && p.id !== "gone" ? p.name : null} size={20} /><span className="truncate">{p.name}</span></> }))} />}
          </section>
          <section aria-labelledby="sum-due" className="min-w-0">
            <div className="flex items-center justify-between"><h2 id="sum-due" className="text-md font-semibold">Due soon</h2><Link href={`${base}/calendar`} className="text-sm text-fg-accent hover:underline">Open calendar</Link></div>
            {due.length === 0 ? <EmptyState icon={<CalendarCheck2 />} title="Nothing due this week" body="Open items due in the next 7 days, or overdue, show up here." /> : (
              <ul className="mt-3 overflow-hidden rounded-md border border-border">
                {due.slice(0, 10).map((i) => (
                  <li key={i.id} className="border-b border-border last:border-0">
                    <Link href={`/browse/${i.key}`} className="flex min-h-11 items-center gap-2 px-3 py-1.5 hover:bg-surface">
                      <WorkTypeIcon type={i.type.icon} />
                      <span className="shrink-0 font-mono text-xs text-fg-muted">{i.key}</span>
                      <span className="min-w-0 flex-1 truncate">{i.summary}</span>
                      <span className={cn("shrink-0 rounded-xs px-1.5 text-xs", i.dueDate! < today ? "bg-danger-subtle text-fg-danger" : "bg-surface-sunken text-fg-muted")}>{i.dueDate! < today ? "Overdue · " : ""}{i.dueDate === today ? "Today" : dayLabel(i.dueDate!)}</span>
                      <Avatar name={i.assignee?.displayName} size={24} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {due.length > 10 && <p className="mt-2 text-sm text-fg-muted">And {due.length - 10} more on the calendar.</p>}
          </section>
          <section aria-labelledby="sum-act" className="min-w-0">
            <h2 id="sum-act" className="text-md font-semibold">Recent activity</h2>
            {activity.length === 0 ? <p className="mt-3 text-fg-subtle">Nothing has happened yet.</p> : (
              <ol className="mt-3 flex flex-col gap-3">
                {activity.map((e) => (
                  <li key={e.id} className="flex gap-3">
                    <Avatar name={e.actor} size={24} />
                    <p className="min-w-0 flex-1">
                      <strong className="font-semibold">{e.actor ?? "Someone"}</strong> {e.field === "status" ? "moved" : verbs[e.field] ?? "updated"}{" "}
                      <Link href={`/browse/${e.itemKey}`} className="text-fg-accent underline">{e.itemKey} {e.summary}</Link>{e.field === "status" && <> to <span className="font-semibold">{e.to}</span></>}
                      <span className="block text-sm text-fg-muted"><RelTime iso={e.createdAt} /></span>
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
