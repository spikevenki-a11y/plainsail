"use client";
import * as Av from "@radix-ui/react-avatar";
import { Layers, BookOpen, SquareCheck, Bug, ListTree, Loader2, User } from "lucide-react";
import { cn } from "@/lib/cn";

/* ---------------- Status lozenge ---------------- */
export type StatusCategory = "todo" | "in_progress" | "done";
const lozenge: Record<StatusCategory, string> = {
  todo: "bg-status-todo-bg text-status-todo-text",
  in_progress: "bg-status-progress-bg text-status-progress-text",
  done: "bg-status-done-bg text-status-done-text",
};
export function StatusLozenge({ name, category, className }: { name: string; category: StatusCategory; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 max-w-40 items-center truncate rounded-xs px-1.5 text-xs uppercase tracking-wide", lozenge[category], className)}>
      {name}
    </span>
  );
}

/* ---------------- Generic badge / count ---------------- */
export function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "accent" | "danger" | "success" | "warning" }) {
  const t = {
    neutral: "bg-surface-sunken text-fg-muted",
    accent: "bg-accent-subtle text-fg-accent",
    danger: "bg-danger-subtle text-fg-danger",
    success: "bg-success-subtle text-fg-success",
    warning: "bg-warning-subtle text-fg-warning",
  }[tone];
  return <span className={cn("inline-flex h-5 min-w-5 items-center justify-center rounded-pill px-1.5 text-xs", t)}>{children}</span>;
}

/* ---------------- Work type icon (own glyph set, Lucide MIT) ---------------- */
export type WorkTypeKey = "epic" | "story" | "task" | "bug" | "subtask";
const typeMeta: Record<WorkTypeKey, { Icon: typeof Layers; color: string; label: string }> = {
  epic: { Icon: Layers, color: "text-type-epic", label: "Epic" },
  story: { Icon: BookOpen, color: "text-type-story", label: "Story" },
  task: { Icon: SquareCheck, color: "text-type-task", label: "Task" },
  bug: { Icon: Bug, color: "text-type-bug", label: "Bug" },
  subtask: { Icon: ListTree, color: "text-type-subtask", label: "Sub-task" },
};
export function WorkTypeIcon({ type, size = 16 }: { type: WorkTypeKey; size?: number }) {
  const { Icon, color, label } = typeMeta[type];
  return (
    <span role="img" aria-label={label} title={label} className={cn("inline-flex shrink-0", color)}>
      <Icon width={size} height={size} strokeWidth={2.25} aria-hidden />
    </span>
  );
}

/* ---------------- Priority: signal bars (deliberately not arrows/chevrons) ---------------- */
const prio = [
  { label: "Highest", color: "text-priority-highest", bars: 4 },
  { label: "High", color: "text-priority-high", bars: 3 },
  { label: "Medium", color: "text-priority-medium", bars: 2 },
  { label: "Low", color: "text-priority-low", bars: 1 },
  { label: "Lowest", color: "text-priority-lowest", bars: 0 },
];
export function PriorityIcon({ priority }: { priority: 1 | 2 | 3 | 4 | 5 }) {
  const p = prio[priority - 1];
  return (
    <span role="img" aria-label={`Priority: ${p.label}`} title={`Priority: ${p.label}`} className={cn("inline-flex shrink-0", p.color)}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <rect
            key={i}
            x={1.5 + i * 3.5}
            y={12 - i * 3}
            width="2.5"
            height={2.5 + i * 3}
            rx="0.75"
            fill={i < p.bars ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={i < p.bars ? 0 : 1}
            opacity={i < p.bars ? 1 : 0.6}
          />
        ))}
      </svg>
    </span>
  );
}
export const priorityLabel = (p: number) => prio[p - 1]?.label;

/* ---------------- Avatar ---------------- */
export function Avatar({ name, src, size = 24 }: { name?: string | null; src?: string | null; size?: 20 | 24 | 32 | 40 }) {
  const initials = name ? name.split(/\s+/).map((s) => s[0]).slice(0, 2).join("").toUpperCase() : "";
  // deterministic tint from the name, from a fixed set of contrast-checked pairs
  const tints = ["bg-accent-subtle text-fg-accent", "bg-info-subtle text-fg-info", "bg-success-subtle text-fg-success", "bg-warning-subtle text-fg-warning", "bg-danger-subtle text-fg-danger"];
  const tint = name ? tints[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % tints.length] : "bg-surface-sunken text-fg-muted";
  const font = size <= 24 ? "text-[10px]" : "text-sm";
  return (
    <Av.Root
      role="img"
      aria-label={name ?? "Unassigned"}
      className={cn("inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-pill font-semibold ring-2 ring-bg", tint, font)}
      style={{ width: size, height: size }}
      title={name ?? "Unassigned"}
    >
      {src && <Av.Image src={src} alt="" className="size-full object-cover" />}
      <Av.Fallback delayMs={src ? 300 : 0} aria-hidden>
        {/* initials as generated content: decorative, so a button's name ("Show Ana Silva's items") isn't contradicted by "AS" */}
        {name ? <span data-initials={initials} className="before:content-[attr(data-initials)]" /> : <User className="size-3.5" aria-hidden />}
      </Av.Fallback>
    </Av.Root>
  );
}
export function AvatarGroup({ people, max = 4, size = 24 }: { people: { name: string; src?: string }[]; max?: number; size?: 24 | 32 }) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <div role="group" className="flex items-center -space-x-1" aria-label={`${people.length} people`}>
      {shown.map((p) => <Avatar key={p.name} name={p.name} src={p.src} size={size} />)}
      {extra > 0 && (
        <span className="inline-flex items-center justify-center rounded-pill bg-surface-sunken text-[10px] font-semibold text-fg-muted ring-2 ring-bg" style={{ width: size, height: size }} title={people.slice(max).map((p) => p.name).join(", ")}>
          +{extra}
        </span>
      )}
    </div>
  );
}

/* ---------------- Feedback ---------------- */
export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-fg-muted">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block animate-pulse rounded-xs bg-surface-hover motion-reduce:animate-none", className)} />;
}
export function EmptyState({ icon, title, body, action }: { icon: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-pill bg-accent-subtle text-fg-accent [&>svg]:size-6" aria-hidden>{icon}</span>
      <div>
        <h3 className="text-md font-semibold">{title}</h3>
        {body && <p className="mx-auto mt-1 max-w-80 text-base text-fg-muted">{body}</p>}
      </div>
      {action}
    </div>
  );
}
