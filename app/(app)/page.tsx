import { Suspense } from "react";
import { RelTime, Greeting } from "@/components/ui/time";
import Link from "next/link";
import { CheckCircle2, FolderPlus } from "lucide-react";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { Avatar, EmptyState, PriorityIcon, StatusLozenge, WorkTypeIcon } from "@/components/ui/display";
import { buttonStyles } from "@/components/ui/button";
import { PageSkeleton } from "@/components/app/skeletons";
import type { ItemView } from "@/lib/data/types";

export default function Home() {
  return <main id="main" className="min-h-0 flex-1 overflow-y-auto"><Suspense fallback={<PageSkeleton rows={8} />}><ForYou /></Suspense></main>;
}

async function ForYou() {
  const { user } = await requireMember();
  const v = await data.forYou(user.id);
  if (!v) return null;
  return (
    <div className="mx-auto w-full max-w-content-max px-4 py-6 sm:px-6">
      <p className="text-sm text-fg-muted">{v.org.name}</p>
      <h1 className="text-xl font-semibold"><Greeting name={user.displayName.split(" ")[0]} /></h1>

      <section aria-labelledby="spaces-h" className="mt-6">
        <div className="flex items-center justify-between"><h2 id="spaces-h" className="font-semibold">Your projects</h2><Link href="/projects" className="text-sm text-fg-accent hover:underline">View all</Link></div>
        {v.spaces.length === 0 ? (
          <EmptyState icon={<FolderPlus />} title="No projects yet" body="A project is where one team’s work lives. Make one, then add your first item." action={<Link href="/projects?new=1" className={buttonStyles({ variant: "primary" })}>Create a project</Link>} />
        ) : (
          <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {v.spaces.map((s) => (
              <li key={s.id}>
                <Link href={`/s/${s.key}`} className="flex items-center gap-3 rounded-md border border-border p-3 hover:bg-surface">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-info-subtle font-mono text-xs font-semibold text-fg-info" aria-hidden>{s.key.slice(0, 4)}</span>
                  <span className="min-w-0"><span className="block truncate font-semibold">{s.name}</span><span className="block text-sm text-fg-muted">{s.kind === "scrum" ? "Scrum" : "Kanban"} · {s.itemCount} items</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="assigned-h" className="min-w-0">
          <h2 id="assigned-h" className="font-semibold">Assigned to you <span className="font-normal text-fg-muted">({v.assigned.length})</span></h2>
          {v.assigned.length === 0
            ? <EmptyState icon={<CheckCircle2 />} title="Nothing assigned to you" body="Items assigned to you that aren't done show up here." />
            : <ItemList items={v.assigned} />}
        </section>
        <section aria-labelledby="recent-h" className="min-w-0">
          <h2 id="recent-h" className="font-semibold">Recently updated</h2>
          <ItemList items={v.recent} showWhen />
        </section>
      </div>
    </div>
  );
}

function ItemList({ items, showWhen }: { items: ItemView[]; showWhen?: boolean }) {
  return (
    <ul className="mt-2 overflow-hidden rounded-md border border-border">
      {items.map((i) => (
        <li key={i.id} className="border-b border-border last:border-0">
          <Link href={`/browse/${i.key}`} className="flex min-h-11 items-center gap-2 px-3 py-1.5 hover:bg-surface">
            <WorkTypeIcon type={i.type.icon} />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{i.summary}</span>
              <span className="block font-mono text-xs text-fg-muted">{i.key}{showWhen && <span className="font-sans"> · <RelTime iso={i.updatedAt} /></span>}</span>
            </span>
            <StatusLozenge name={i.status.name} category={i.status.category} className="max-sm:hidden" />
            <PriorityIcon priority={i.priority} />
            <Avatar name={i.assignee?.displayName} size={24} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
