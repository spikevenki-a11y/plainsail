import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { SpaceSidebar } from "@/components/app/space-sidebar";
import { EmptyState } from "@/components/ui/display";
import { PageSkeleton } from "@/components/app/skeletons";

export default function SpaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ key: string }> }) {
  return (
    <Suspense fallback={<div className="flex min-h-0 flex-1"><div className="w-sidebar-width shrink-0 border-r border-border bg-surface max-md:hidden" /><PageSkeleton /></div>}>
      <Space params={params}>{children}</Space>
    </Suspense>
  );
}

async function Space({ children, params }: { children: React.ReactNode; params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { user } = await requireMember();
  const ctx = await data.getSpaceContext(user.id, key);
  if (ctx === "not_found") notFound();
  if (ctx === "forbidden")
    return (
      <main id="main" className="flex flex-1 items-center justify-center">
        <EmptyState icon={<Lock />} title="You don't have access to this project" body="Ask a project admin to add you, or pick another project from the Projects list." />
      </main>
    );
  return (
    <div className="flex min-h-0 flex-1">
      <SpaceSidebar space={{ key: ctx.space.key, name: ctx.space.name, kind: ctx.space.kind }} role={ctx.role} />
      <main id="main" className="relative flex min-w-0 flex-1 flex-col overflow-hidden">{children}</main>
    </div>
  );
}
