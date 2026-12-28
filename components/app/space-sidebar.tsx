"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocalFlag, useNarrow } from "@/lib/use-local-flag";
import { LayoutGrid, ListTodo, Columns3, CalendarDays, GanttChart, Table2, BarChart3, Settings, PanelLeftClose, PanelLeftOpen, Eye } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconButton } from "@/components/ui/button";
import type { SpaceRole } from "@/lib/data/types";

export function SpaceSidebar({ space, role }: { space: { key: string; name: string; kind: "scrum" | "kanban" }; role: SpaceRole }) {
  const path = usePathname();
  const [stored, setStored] = useLocalFlag("sidebar-collapsed");
  const narrow = useNarrow();
  const collapsed = stored || narrow;
  const toggle = () => setStored(!collapsed);
  const base = `/s/${space.key}`;
  const nav = [
    { href: `${base}/summary`, icon: LayoutGrid, label: "Summary" },
    { href: `${base}/timeline`, icon: GanttChart, label: "Timeline" },
    ...(space.kind === "scrum" ? [{ href: `${base}/backlog`, icon: ListTodo, label: "Backlog" }] : []),
    { href: `${base}/board`, icon: Columns3, label: space.kind === "scrum" ? "Active sprint" : "Board" },
    { href: `${base}/list`, icon: Table2, label: "List" },
    { href: `${base}/calendar`, icon: CalendarDays, label: "Calendar" },
    { href: `${base}/reports`, icon: BarChart3, label: "Reports" },
  ];
  return (
    <nav aria-label={`${space.name} project`} className={cn("flex shrink-0 flex-col border-r border-border bg-surface transition-[width] transition-base", collapsed ? "w-sidebar-collapsed" : "w-sidebar-width")}>
      <div className={cn("flex items-center gap-2 py-3", collapsed ? "flex-col px-2" : "px-3")}>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-sm bg-info-subtle font-mono text-[10px] font-semibold text-fg-info" aria-hidden>{space.key.slice(0, 4)}</span>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold" title={space.name}>{space.name}</p>
            <p className="truncate text-sm text-fg-muted">{space.kind === "scrum" ? "Scrum project" : "Kanban project"}</p>
          </div>
        )}
        <IconButton label={collapsed ? "Expand sidebar" : "Collapse sidebar"} icon={collapsed ? <PanelLeftOpen /> : <PanelLeftClose />} size="sm" onClick={toggle} aria-expanded={!collapsed} />
      </div>
      {role === "viewer" && !collapsed && (
        <p className="mx-3 mb-2 flex items-center gap-1.5 rounded-sm bg-info-subtle px-2 py-1 text-sm text-fg-info"><Eye className="size-3.5" aria-hidden /> View only</p>
      )}
      <ul className="flex flex-col gap-0.5 px-2">
        {nav.map(({ href, icon: Icon, label }) => {
          const on = path === href || path.startsWith(href + "/");
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                title={collapsed ? label : undefined}
                aria-label={collapsed ? label : undefined}
                className={cn(
                  "flex h-8 items-center gap-2.5 rounded-sm px-2 text-base",
                  collapsed && "justify-center",
                  on ? "bg-accent-subtle font-semibold text-fg-accent shadow-[inset_3px_0_0_var(--c-accent)]" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                {!collapsed && label}
              </Link>
            </li>
          );
        })}
      </ul>
      <Link
        href={`${base}/settings`}
        aria-label={collapsed ? "Project settings" : undefined}
        aria-current={path.startsWith(`${base}/settings`) ? "page" : undefined}
        className={cn("mx-2 mb-3 mt-auto flex h-8 items-center gap-2.5 rounded-sm px-2 text-base text-fg-muted hover:bg-surface-hover", collapsed && "justify-center")}
      >
        <Settings className="size-4" aria-hidden /> {!collapsed && "Project settings"}
      </Link>
    </nav>
  );
}
