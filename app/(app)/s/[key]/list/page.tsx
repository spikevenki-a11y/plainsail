import { Suspense } from "react";
import { notFound } from "next/navigation";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { panelItem } from "@/lib/page-data";
import { ListScreen } from "@/components/app/list-screen";
import { PageSkeleton } from "@/components/app/skeletons";

type Props = { params: Promise<{ key: string }>; searchParams: Promise<{ item?: string }> };
export default function Page(props: Props) { return <Suspense fallback={<PageSkeleton rows={10} />}><List {...props} /></Suspense>; }
async function List({ params, searchParams }: Props) {
  const [{ key }, sp, { user }] = await Promise.all([params, searchParams, requireMember()]);
  const v = await data.listItems(user.id, key);
  if (typeof v === "string") notFound();
  const { detail, notFoundKey } = await panelItem(user.id, sp.item);
  return <ListScreen ctx={v.ctx} items={v.items} detail={detail} notFoundKey={notFoundKey} me={user.id} />;
}
