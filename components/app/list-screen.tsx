"use client";
import { useState } from "react";
import { Table2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { EmptyState } from "@/components/ui/display";
import { ItemsTable } from "./items-table";
import { FilterBar, ItemPanelSlot, ScreenHeader, matches, noFilters, type Filters } from "./screen-bits";
import type { ItemDetail, ItemView, SpaceContext } from "@/lib/data/types";

export function ListScreen({ ctx, items, detail, notFoundKey, me }: { ctx: SpaceContext; items: ItemView[]; detail: ItemDetail | null; notFoundKey?: string; me: string }) {
  const base = `/s/${ctx.space.key}/list`;
  const [filters, setFilters] = useState<Filters>(noFilters);
  const shown = items.filter((i) => matches(filters, me, i));
  const selectedKey = detail?.item.key ?? notFoundKey;
  return (
    <div className="flex min-h-0 flex-1">
      <div className={cn("flex min-w-0 flex-1 flex-col", selectedKey && "max-md:hidden")}>
        <ScreenHeader crumbs={[{ href: "/projects", label: "Projects" }, { href: base, label: ctx.space.name }]} title="List">
          <FilterBar filters={filters} onChange={setFilters} people={ctx.people} types={ctx.types} />
        </ScreenHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-4 sm:px-6">
          {items.length === 0 ? <EmptyState icon={<Table2 />} title="No items in this project yet" body="Press C or use Create to add the first one." />
            : shown.length === 0 ? <EmptyState icon={<Table2 />} title="No items match the filters" />
            : <>
                <p className="mb-2 text-sm text-fg-muted" aria-live="polite">{shown.length} of {items.length} items</p>
                <ItemsTable items={shown} pointsField={ctx.space.fields.points} label={`${ctx.space.name} items`} selectedKey={selectedKey} hrefPrefix={`${base}?item=`} />
              </>}
        </div>
      </div>
      <ItemPanelSlot detail={detail} notFoundKey={notFoundKey} base={base} lookup={(k) => items.find((i) => i.key === k)} />
    </div>
  );
}
