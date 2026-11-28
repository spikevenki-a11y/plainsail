import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/cn";

export function Table({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table aria-label={label} className="w-full border-collapse text-base">{children}</table>
    </div>
  );
}
export function Th({ children, sort, onSort, className }: { children: React.ReactNode; sort?: "asc" | "desc" | "none"; onSort?: () => void; className?: string }) {
  const Icon = sort === "asc" ? ArrowUp : sort === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <th
      scope="col"
      aria-sort={sort === "asc" ? "ascending" : sort === "desc" ? "descending" : sort ? "none" : undefined}
      className={cn("sticky top-0 h-9 border-b border-border bg-surface px-3 text-left text-sm font-semibold text-fg-muted", className)}
    >
      {onSort ? (
        <button type="button" onClick={onSort} className="inline-flex items-center gap-1 hover:text-fg">
          {children}<Icon className={cn("size-3.5", sort === "none" && "opacity-50")} aria-hidden />
        </button>
      ) : children}
    </th>
  );
}
export function Td({ children, className }: { children: React.ReactNode; className?: string }) {
  return <td className={cn("h-10 border-b border-border px-3", className)}>{children}</td>;
}
export function Tr({ children, selected }: { children: React.ReactNode; selected?: boolean }) {
  return <tr aria-selected={selected} className={cn("hover:bg-surface [&:last-child>td]:border-b-0", selected && "bg-surface-selected")}>{children}</tr>;
}
