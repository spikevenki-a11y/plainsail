import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { panelItem } from "@/lib/page-data";
import { BacklogScreen } from "@/components/app/backlog-screen";
import { PageSkeleton } from "@/components/app/skeletons";

type Props = { params: Promise<{ key: string }>; searchParams: Promise<{ item?: string }> };
export default function Page(props: Props) {
  return <Suspense fallback={<PageSkeleton rows={10} />}><Backlog {...props} /></Suspense>;
}
async function Backlog({ params, searchParams }: Props) {
  const [{ key }, sp, { user }] = await Promise.all([params, searchParams, requireMember()]);
  const view = await data.getBacklog(user.id, key);
  if (typeof view === "string") notFound();
  if (view.ctx.space.kind === "kanban") redirect(`/s/${view.ctx.space.key}/board`);
  const { detail, notFoundKey } = await panelItem(user.id, sp.item);
  return <BacklogScreen view={view} detail={detail} notFoundKey={notFoundKey} me={user.id} />;
}
