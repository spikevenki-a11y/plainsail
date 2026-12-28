"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, Rocket } from "lucide-react";
import { EmptyState, StatusLozenge, WorkTypeIcon } from "@/components/ui/display";
import { buttonStyles } from "@/components/ui/button";
import { Select } from "@/components/ui/overlays";
import { ScreenHeader } from "./screen-bits";
import { BurndownChart, VelocityChart } from "./charts";
import type { ReportItem, SprintReport } from "@/lib/data/pg";

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-md border border-border p-4">
      <p className="text-sm text-fg-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-sm text-fg-muted">{sub}</p>}
    </div>
  );
}
function ItemTable({ title, items, empty, base }: { title: string; items: ReportItem[]; empty: string; base: string }) {
  const points = items.reduce((a, i) => a + (i.points ?? 0), 0);
  return (
    <section aria-labelledby={`rep-${title}`} className="min-w-0">
      <h3 id={`rep-${title}`} className="font-semibold">{title} <span className="font-normal text-fg-muted">({items.length} · {points} pts)</span></h3>
      {items.length === 0 ? <p className="mt-2 text-fg-subtle">{empty}</p> : (
        <ul className="mt-2 overflow-hidden rounded-sm border border-border">
          {items.map((i) => (
            <li key={i.id} className="flex min-h-10 items-center gap-2 border-b border-border px-2 last:border-0">
              <WorkTypeIcon type={i.typeIcon} />
              <Link href={`${base}?item=${i.key}`} className="shrink-0 font-mono text-xs text-fg-muted hover:underline">{i.key}</Link>
              <Link href={`${base}?item=${i.key}`} className="min-w-0 flex-1 truncate hover:underline">{i.summary}</Link>
              <StatusLozenge name={i.status} category={i.category} className="max-sm:hidden" />
              <span className="w-8 text-right tabular-nums">{i.points ?? "–"}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ReportsScreen({ report }: { report: SprintReport }) {
  const router = useRouter();
  const { ctx, sprint } = report;
  const base = `/s/${ctx.space.key}`;
  const crumbs = [{ href: "/projects", label: "Projects" }, { href: base, label: ctx.space.name }];
  if (ctx.space.kind !== "scrum")
    return <div className="flex flex-1 flex-col"><ScreenHeader crumbs={crumbs} title="Reports" /><div className="flex flex-1 items-center justify-center"><EmptyState icon={<BarChart3 />} title="Sprint reports are for scrum projects" body="This is a kanban project, so there are no sprints to report on." /></div></div>;
  if (!sprint)
    return <div className="flex flex-1 flex-col"><ScreenHeader crumbs={crumbs} title="Reports" /><div className="flex flex-1 items-center justify-center"><EmptyState icon={<Rocket />} title="No sprint has started yet" body="Reports appear once a sprint is running. Start one from the backlog." action={<Link href={`${base}/backlog`} className={buttonStyles({ variant: "primary" })}>Go to the backlog</Link>} /></div></div>;

  const doneShare = report.committedPoints ? Math.round((report.completedPoints / report.committedPoints) * 100) : null;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <ScreenHeader crumbs={crumbs} title="Reports"
        actions={<div className="w-64"><Select label="Sprint" value={sprint.id} onValueChange={(v) => router.push(`${base}/reports?sprint=${v}`)}
          options={report.sprints.map((s) => ({ value: s.id, label: `${s.name}${s.state === "active" ? " (running)" : ""}` }))} /></div>} />
      <div className="flex flex-col gap-8 px-4 py-6 sm:px-6">
        <div>
          <h2 className="text-md font-semibold">{sprint.name}</h2>
          <p className="text-fg-muted">{date(sprint.startAt)} – {date(sprint.completedAt ?? sprint.endAt)}{sprint.state === "active" ? " · running" : " · finished"}{sprint.goal ? ` · Goal: ${sprint.goal}` : ""}</p>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Committed at start" value={`${report.committedPoints} pts`} />
            <Tile label={sprint.state === "active" ? "Done so far" : "Completed"} value={`${report.completedPoints} pts`} sub={doneShare != null ? `${doneShare}% of the commitment` : undefined} />
            <Tile label="Items done" value={`${report.completed.length} of ${report.completed.length + report.notCompleted.length}`} />
            <Tile label="Added after start" value={String(report.added.length)} sub={report.removed.length ? `${report.removed.length} removed` : undefined} />
          </div>
        </div>
        <section aria-labelledby="burn-h">
          <h2 id="burn-h" className="text-md font-semibold">Burndown</h2>
          <p className="text-sm text-fg-muted">Story points not yet done at the end of each day ({report.timeZone.replace(/_/g, " ")}).</p>
          <div className="mt-3 max-w-[900px]"><BurndownChart data={report.burndown} title={`${sprint.name} burndown`} /></div>
        </section>
        <section aria-labelledby="sr-h">
          <h2 id="sr-h" className="text-md font-semibold">Sprint report</h2>
          <div className="mt-3 grid gap-6 lg:grid-cols-2">
            <ItemTable title="Completed" items={report.completed} empty="Nothing finished yet." base={`${base}/list`} />
            <ItemTable title={sprint.state === "active" ? "Not done yet" : "Not completed"} items={report.notCompleted} empty="Everything planned is done." base={`${base}/list`} />
            <ItemTable title="Added after the sprint started" items={report.added} empty="No scope was added." base={`${base}/list`} />
            <ItemTable title="Removed during the sprint" items={report.removed} empty="Nothing was taken out." base={`${base}/list`} />
          </div>
        </section>
        <section aria-labelledby="vel-h">
          <h2 id="vel-h" className="text-md font-semibold">Velocity</h2>
          <p className="text-sm text-fg-muted">Points committed and completed in the last {Math.max(report.velocity.length, 1)} finished {report.velocity.length === 1 ? "sprint" : "sprints"}.</p>
          {report.velocity.length === 0 ? <p className="mt-3 text-fg-subtle">Finish a sprint to start tracking velocity.</p>
            : <div className="mt-3 max-w-[900px]"><VelocityChart data={report.velocity} /></div>}
        </section>
      </div>
    </div>
  );
}
