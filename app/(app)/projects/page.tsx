import { Suspense } from "react";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { SpacesScreen } from "@/components/app/spaces-screen";
import { PageSkeleton } from "@/components/app/skeletons";

type Props = { searchParams: Promise<{ new?: string }> };
export default function Page(props: Props) {
  return <main id="main" className="min-h-0 flex-1 overflow-y-auto"><Suspense fallback={<PageSkeleton />}><Spaces {...props} /></Suspense></main>;
}
async function Spaces({ searchParams }: Props) {
  const [{ user, org }, sp] = await Promise.all([requireMember(), searchParams]);
  const spaces = await data.listSpaces(user.id, org.id);
  return <SpacesScreen orgId={org.id} canCreate={org.role !== "guest"} openNew={sp.new === "1"}
    spaces={spaces.map((s) => ({ id: s.id, key: s.key, name: s.name, kind: s.kind, lead: s.lead?.displayName ?? null, itemCount: s.itemCount, role: s.role }))} />;
}
