import { Suspense } from "react";
import { notFound } from "next/navigation";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { panelItem } from "@/lib/page-data";
import { BoardScreen } from "@/components/app/board-screen";
import { BoardSkeleton } from "@/components/app/skeletons";

type Props = { params: Promise<{ key: string }>; searchParams: Promise<{ item?: string }> };
export default function Page(props: Props) {
  return <Suspense fallback={<BoardSkeleton />}><Board {...props} /></Suspense>;
}
async function Board({ params, searchParams }: Props) {
  const [{ key }, sp, { user }] = await Promise.all([params, searchParams, requireMember()]);
  const view = await data.getBoard(user.id, key);
  if (typeof view === "string") notFound();
  const { detail, notFoundKey } = await panelItem(user.id, sp.item);
  return <BoardScreen view={view} detail={detail} notFoundKey={notFoundKey} me={user.id} />;
}
