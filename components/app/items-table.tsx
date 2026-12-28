"use client";
import { RelTime } from "@/components/ui/time";
import Link from "next/link";
import { useState } from "react";
import { Avatar, PriorityIcon, StatusLozenge, WorkTypeIcon } from "@/components/ui/display";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import type { ItemView } from "@/lib/data/types";

type Key = "key" | "summary" | "status" | "assignee" | "priority" | "points" | "updated";
const getters: Record<Key, (i: ItemView) => string | number> = {
  key: (i) => i.number, summary: (i) => i.summary.toLowerCase(), status: (i) => i.status.position, assignee: (i) => i.assignee?.displayName ?? "~",
  priority: (i) => i.priority, points: (i) => i.points ?? -1, updated: (i) => i.updatedAt,
};

/** Sortable items table for the list view and search results. A row links to `${hrefPrefix}${key}`. */
export function ItemsTable({ items, hrefPrefix, selectedKey, label, showSpace, pointsField = true }: {
  items: ItemView[]; hrefPrefix: string; selectedKey?: string; label: string; showSpace?: boolean;
  /** false when the project has story points switched off; the column still shows if an item has points */
  pointsField?: boolean;
}) {
  const showPoints = pointsField || items.some((i) => i.points != null);
  const [sort, setSort] = useState<{ by: Key; dir: "asc" | "desc" }>({ by: "updated", dir: "desc" });
  const sorted = [...items].sort((a, b) => { const x = getters[sort.by](a), y = getters[sort.by](b); const c = x < y ? -1 : x > y ? 1 : 0; return sort.dir === "asc" ? c : -c; });
  const th = (by: Key, text: string, cls?: string) => (
    <Th className={cls} sort={sort.by === by ? sort.dir : "none"} onSort={() => setSort((s) => ({ by, dir: s.by === by && s.dir === "asc" ? "desc" : "asc" }))}>{text}</Th>
  );
  return (
    <Table label={label}>
      <thead><tr>
        <Th className="w-10"><span className="sr-only">Type</span></Th>{th("key", "Key", "w-24")}{th("summary", "Summary")}{th("status", "Status", "max-sm:hidden")}
        {th("assignee", "Assignee", "max-md:hidden")}{th("priority", "Priority", "max-lg:hidden")}{showPoints && th("points", "Points", "max-lg:hidden text-right")}{th("updated", "Updated", "max-md:hidden")}
      </tr></thead>
      <tbody>
        {sorted.map((i) => (
          <Tr key={i.id} selected={selectedKey === i.key}>
            <Td><WorkTypeIcon type={i.type.icon} /></Td>
            <Td className="whitespace-nowrap font-mono text-xs text-fg-muted">{i.key}</Td>
            <Td><Link href={`${hrefPrefix}${i.key}`} scroll={false} className="line-clamp-2 hover:underline">{i.summary}</Link>{showSpace && i.epic && <span className="text-sm text-fg-muted"> · {i.epic.summary}</span>}</Td>
            <Td className="max-sm:hidden"><StatusLozenge name={i.status.name} category={i.status.category} /></Td>
            <Td className="max-md:hidden"><span className="flex items-center gap-2 whitespace-nowrap"><Avatar name={i.assignee?.displayName} size={24} />{i.assignee?.displayName ?? <span className="text-fg-subtle">Unassigned</span>}</span></Td>
            <Td className="max-lg:hidden"><PriorityIcon priority={i.priority} /></Td>
            {showPoints && <Td className="max-lg:hidden text-right">{i.points ?? "–"}</Td>}
            <Td className="max-md:hidden whitespace-nowrap text-sm text-fg-muted"><RelTime iso={i.updatedAt} /></Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}
