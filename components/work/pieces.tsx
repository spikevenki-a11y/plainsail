"use client";
import { Flag, Plus, MoreHorizontal, ChevronDown, ChevronRight, GripVertical } from "lucide-react";
import { cn } from "@/lib/cn";
import { Avatar, Badge, PriorityIcon, StatusLozenge, WorkTypeIcon, type StatusCategory, type WorkTypeKey } from "@/components/ui/display";
import { Button, IconButton } from "@/components/ui/button";

export type ItemLite = {
  key: string;
  summary: string;
  type: WorkTypeKey;
  priority: 1 | 2 | 3 | 4 | 5;
  points?: number;
  assignee?: string;
  status: { name: string; category: StatusCategory };
  epic?: string;
  flagged?: boolean;
  labels?: string[];
};

/* ---------------- Board card ----------------
   Whole card is one button (opens the panel). Drag handle semantics come from dnd-kit's
   keyboard sensor at build time: Space to lift, arrows to move, Space to drop, Esc to cancel. */
export function BoardCard({ item, state = "default", onOpen }: { item: ItemLite; state?: "default" | "selected" | "dragging" | "ghost"; onOpen?: () => void }) {
  const done = item.status.category === "done";
  return (
    <div
      className={cn(
        "group relative rounded-sm bg-bg shadow-card transition-shadow transition-fast",
        state === "selected" && "outline-2 outline-focus",
        state === "dragging" && "rotate-[1.5deg] shadow-card-drag",
        state === "ghost" && "opacity-40",
        item.flagged && "bg-warning-subtle",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${item.key} ${item.summary}`}
        className="block w-full rounded-sm p-3 text-left hover:bg-surface focus-visible:outline-offset-0"
      >
        <p className="line-clamp-3 text-base text-fg">{item.summary}</p>
        {(item.epic || item.labels?.length) && (
          <div className="mt-2 flex flex-wrap gap-1">
            {item.epic && <span className="truncate rounded-xs bg-surface-sunken px-1.5 text-xs uppercase tracking-wide text-fg-muted">{item.epic}</span>}
            {item.labels?.map((l) => <span key={l} className="rounded-xs border border-border px-1.5 text-xs text-fg-muted">{l}</span>)}
          </div>
        )}
        <div className="mt-3 flex items-center gap-2">
          <WorkTypeIcon type={item.type} />
          <span className={cn("font-mono text-xs text-fg-muted", done && "line-through")}>{item.key}</span>
          {item.flagged && <Flag className="size-3.5 text-fg-warning" aria-label="Flagged" />}
          <span className="ml-auto flex items-center gap-2">
            <PriorityIcon priority={item.priority} />
            {item.points !== undefined && <Badge>{item.points}</Badge>}
            <Avatar name={item.assignee} size={24} />
          </span>
        </div>
      </button>
    </div>
  );
}

/* ---------------- Board column ---------------- */
export function BoardColumn({
  name, count, wipMax, children, dropDisabled, dropActive, onAdd,
}: {
  name: string; count: number; wipMax?: number; children?: React.ReactNode; dropDisabled?: boolean; dropActive?: boolean; onAdd?: () => void;
}) {
  const over = wipMax !== undefined && count > wipMax;
  return (
    <section
      aria-label={`${name}, ${count} items${over ? `, over limit of ${wipMax}` : ""}`}
      className={cn(
        "flex w-board-column-width shrink-0 flex-col rounded-md bg-surface-sunken transition-colors transition-fast",
        over && "bg-wip-exceeded-bg",
        dropActive && "outline-2 -outline-offset-2 outline-focus",
        dropDisabled && "opacity-50",
      )}
    >
      <header className="flex h-10 items-center gap-2 px-3">
        <h3 className="truncate text-xs uppercase tracking-wide text-fg-muted">{name}</h3>
        <span className={cn("text-xs", over ? "font-semibold text-fg-danger" : "text-fg-muted")}>
          {count}{wipMax !== undefined && ` / ${wipMax}`}
        </span>
        {dropDisabled && <span className="ml-auto text-xs text-fg-muted">Can’t move here</span>}
      </header>
      <div className="flex min-h-20 flex-col gap-1.5 px-1.5 pb-1.5">
        {children}
        {count === 0 && !dropDisabled && <p className="rounded-sm border border-dashed border-border-strong p-3 text-center text-sm text-fg-subtle">Drop items here</p>}
        {onAdd && (
          <Button variant="ghost" size="sm" className="justify-start" onClick={onAdd}>
            <Plus className="size-4" aria-hidden /> Create
          </Button>
        )}
      </div>
    </section>
  );
}

/* ---------------- Backlog row ---------------- */
export function BacklogRow({ item, selected, dragging, onSelect }: { item: ItemLite; selected?: boolean; dragging?: boolean; onSelect?: () => void }) {
  return (
    <div
      role="row"
      aria-selected={selected}
      className={cn(
        "group flex h-10 items-center gap-2 border-b border-border bg-bg px-2 text-base last:border-b-0",
        "hover:bg-surface",
        selected && "bg-surface-selected hover:bg-surface-selected",
        dragging && "shadow-card-drag",
      )}
    >
      <GripVertical className="size-4 text-fg-subtle opacity-0 group-hover:opacity-100" aria-hidden />
      <WorkTypeIcon type={item.type} />
      <button type="button" onClick={onSelect} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <span className={cn("shrink-0 font-mono text-xs text-fg-muted", item.status.category === "done" && "line-through")}>{item.key}</span>
        <span className="truncate">{item.summary}</span>
      </button>
      {item.epic && <span className="hidden max-w-32 truncate rounded-xs bg-surface-sunken px-1.5 text-xs uppercase tracking-wide text-fg-muted md:inline">{item.epic}</span>}
      <StatusLozenge name={item.status.name} category={item.status.category} />
      <PriorityIcon priority={item.priority} />
      <span className="w-6 text-center">{item.points !== undefined ? <Badge>{item.points}</Badge> : <span role="img" className="text-fg-subtle" aria-label="No estimate">–</span>}</span>
      <Avatar name={item.assignee} size={24} />
      <IconButton label={`More actions for ${item.key}`} icon={<MoreHorizontal />} size="sm" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" />
    </div>
  );
}

/* ---------------- Sprint / backlog container ---------------- */
export function SprintContainer({
  title, meta, state, points, capacity, count, open = true, onToggle, children, action,
}: {
  title: string;
  meta?: string;
  state: "future" | "active" | "backlog";
  points: { todo: number; progress: number; done: number };
  capacity?: number;
  count: number;
  open?: boolean;
  onToggle?: () => void;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  const total = points.todo + points.progress + points.done;
  const over = capacity !== undefined && total > capacity;
  return (
    <section className={cn("rounded-md", state === "backlog" ? "" : "bg-surface p-2")}>
      <header className="flex h-10 items-center gap-2 px-1">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 items-center gap-1.5 rounded-xs text-left">
          {open ? <ChevronDown className="size-4 text-fg-muted" aria-hidden /> : <ChevronRight className="size-4 text-fg-muted" aria-hidden />}
          <h3 className="truncate font-semibold">{title}</h3>
        </button>
        {meta && <span className="truncate text-sm text-fg-muted">{meta}</span>}
        <span className="text-sm text-fg-muted">({count} {count === 1 ? "item" : "items"})</span>
        <span role="img" className="ml-auto flex items-center gap-1" aria-label={`Points: ${points.todo} to do, ${points.progress} in progress, ${points.done} done`}>
          <span className="rounded-pill bg-status-todo-bg px-1.5 text-xs text-status-todo-text">{points.todo}</span>
          <span className="rounded-pill bg-status-progress-bg px-1.5 text-xs text-status-progress-text">{points.progress}</span>
          <span className="rounded-pill bg-status-done-bg px-1.5 text-xs text-status-done-text">{points.done}</span>
        </span>
        {over && <Badge tone="danger">Over capacity: {total}/{capacity}</Badge>}
        {action}
      </header>
      {open && (
        <div role="grid" aria-label={title} className="overflow-hidden rounded-sm border border-border">
          {count === 0 ? (
            <p className="bg-bg p-6 text-center text-base text-fg-muted">
              {state === "backlog" ? "Your backlog is empty. New items you create land here." : "Plan this sprint by dragging items here from the backlog."}
            </p>
          ) : children}
          <button type="button" className="flex h-9 w-full items-center gap-1.5 bg-bg px-3 text-base text-fg-muted hover:bg-surface hover:text-fg">
            <Plus className="size-4" aria-hidden /> Create
          </button>
        </div>
      )}
    </section>
  );
}
