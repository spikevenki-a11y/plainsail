import { Suspense } from "react";
import { SearchX, Search } from "lucide-react";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { EmptyState } from "@/components/ui/display";
import { ItemsTable } from "@/components/app/items-table";
import { SearchForm } from "@/components/app/search-form";
import { SaveFilterButton, SavedFilterList } from "@/components/app/saved-filters";
import { PageSkeleton } from "@/components/app/skeletons";

type Props = { searchParams: Promise<{ q?: string }> };
export default function Page(props: Props) {
  return <main id="main" className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto w-full max-w-content-max px-4 py-6 sm:px-6">
    <h1 className="text-lg font-semibold">Search work</h1>
    <Suspense fallback={<PageSkeleton />}><Results {...props} /></Suspense>
  </div></main>;
}
async function Saved({ q }: { q: string }) {
  const { user } = await requireMember();
  const filters = await data.listSavedFilters(user.id);
  return (
    <aside aria-labelledby="saved-h" className="lg:w-64 lg:shrink-0">
      <h2 id="saved-h" className="mb-2 text-sm font-semibold text-fg-muted">Saved filters</h2>
      <SavedFilterList filters={filters} current={q} />
    </aside>
  );
}
async function Results({ searchParams }: Props) {
  const [{ q = "" }, { user }] = await Promise.all([searchParams, requireMember()]);
  const r = q.trim() ? await data.search(user.id, q) : null;
  return (
    <div className="mt-3 flex flex-col gap-6 lg:flex-row-reverse">
    <Saved q={q} />
    <div className="min-w-0 flex-1">
      <SearchForm q={q} error={r && !r.ok ? r.error : undefined} />
      {r?.ok && <div className="mt-3"><SaveFilterButton query={q} /></div>}
      <div className="mt-4">
        {!r ? <EmptyState icon={<Search />} title="Search across all your projects" body="Type words to match summaries, or narrow down with fields like status:done or assignee:me." />
          : !r.ok ? null
          : r.data.items.length === 0 ? <EmptyState icon={<SearchX />} title="No matching items" body="Try fewer words, or remove a field filter." />
          : <>
              <p className="mb-2 text-sm text-fg-muted" role="status">{r.data.items.length === 200 ? "Showing the first 200 matches" : `${r.data.items.length} ${r.data.items.length === 1 ? "match" : "matches"}`}</p>
              <ItemsTable items={r.data.items} label="Search results" hrefPrefix="/browse/" />
            </>}
      </div>
    </div>
    </div>
  );
}
