"use client";
import { Bell, CircleHelp, Plus, Search, PanelLeftClose, LayoutGrid, ListTodo, Columns3, CalendarDays, GanttChart, Table2, BarChart3, Settings, Star } from "lucide-react";
import { cn } from "@/lib/cn";
import { Avatar, Badge } from "@/components/ui/display";
import { Button, IconButton } from "@/components/ui/button";
import { Kbd } from "@/components/ui/overlays";

/** Placeholder mark: a neutral rounded square with the working initial. /replica-brand replaces it. */
export function LogoMark() {
  return (
    <span className="flex items-center gap-2 font-semibold">
      <span className="flex size-7 items-center justify-center rounded-sm bg-accent text-sm text-on-accent" aria-hidden>A</span>
      <span>App</span>
    </span>
  );
}

export function Topbar({ unread = 0 }: { unread?: number }) {
  return (
    <header className="sticky top-0 z-10 flex h-topbar-height items-center gap-3 border-b border-border bg-bg px-3">
      <LogoMark />
      <div className="relative mx-auto w-full max-w-[560px]">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
        <input
          type="search"
          aria-label="Search work"
          placeholder="Search"
          className="h-control-height-md w-full rounded-sm border border-border-input bg-bg pl-8 pr-12 text-base placeholder:text-fg-subtle hover:bg-surface"
        />
        <span className="absolute right-2 top-1/2 -translate-y-1/2"><Kbd>/</Kbd></span>
      </div>
      <Button variant="primary"><Plus className="size-4" aria-hidden /> Create</Button>
      <span className="relative">
        <IconButton label={unread ? `Notifications, ${unread} unread` : "Notifications"} icon={<Bell />} />
        {unread > 0 && <span className="pointer-events-none absolute -right-0.5 -top-0.5"><Badge tone="danger">{unread}</Badge></span>}
      </span>
      <IconButton label="Help" icon={<CircleHelp />} />
      <Avatar name="Priya Raman" size={32} />
    </header>
  );
}

const nav = [
  { icon: LayoutGrid, label: "Summary" },
  { icon: GanttChart, label: "Timeline" },
  { icon: ListTodo, label: "Backlog" },
  { icon: Columns3, label: "Board" },
  { icon: Table2, label: "List" },
  { icon: CalendarDays, label: "Calendar" },
  { icon: BarChart3, label: "Reports" },
];

export function Sidebar({ active = "Board", collapsed }: { active?: string; collapsed?: boolean }) {
  return (
    <nav aria-label="Space" className={cn("flex shrink-0 flex-col border-r border-border bg-surface", collapsed ? "w-sidebar-collapsed" : "w-sidebar-width")}>
      <div className="flex items-center gap-2 px-3 py-3">
        <span className="flex size-8 items-center justify-center rounded-sm bg-info-subtle font-mono text-xs font-semibold text-fg-info" aria-hidden>WEB</span>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">Website</p>
            <p className="truncate text-sm text-fg-muted">Scrum space</p>
          </div>
        )}
        {!collapsed && <IconButton label="Collapse sidebar" icon={<PanelLeftClose />} size="sm" />}
      </div>
      <ul className="flex flex-col gap-0.5 px-2">
        {nav.map(({ icon: Icon, label }) => {
          const on = label === active;
          return (
            <li key={label}>
              <a
                href="#"
                aria-current={on ? "page" : undefined}
                title={collapsed ? label : undefined}
                className={cn(
                  "flex h-8 items-center gap-2.5 rounded-sm px-2 text-base",
                  on ? "bg-accent-subtle font-semibold text-fg-accent shadow-[inset_3px_0_0_var(--c-accent)]" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                {!collapsed && label}
              </a>
            </li>
          );
        })}
      </ul>
      {!collapsed && (
        <>
          <p className="mt-5 px-4 pb-1 text-xs uppercase tracking-wide text-fg-subtle">Starred</p>
          <a href="#" className="mx-2 flex h-8 items-center gap-2.5 rounded-sm px-2 text-base text-fg-muted hover:bg-surface-hover"><Star className="size-4" aria-hidden /> Mobile app</a>
        </>
      )}
      <a href="#" className="mx-2 mb-3 mt-auto flex h-8 items-center gap-2.5 rounded-sm px-2 text-base text-fg-muted hover:bg-surface-hover">
        <Settings className="size-4" aria-hidden /> {!collapsed && "Space settings"}
      </a>
    </nav>
  );
}
