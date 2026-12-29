import { Suspense } from "react";
import { notFound } from "next/navigation";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { PageSkeleton } from "@/components/app/skeletons";
import { TimelineScreen } from "@/components/app/timeline-screen";
import { panelItem } from "@/lib/page-data";
import { todayIn } from "@/lib/dates";

type Props = { params: Promise<{ key: string }>; searchParams: Promise<{ item?: string }> };
export default function Page(props: Props) { return <Suspense fallback={<PageSkeleton rows={8} />}><Timeline {...props} /></Suspense>; }
async function Timeline({ params, searchParams }: Props) {
  const [{ key }, sp, { user }] = await Promise.all([params, searchParams, requireMember()]);
  const v = await data.getTimeline(user.id, key);
  if (typeof v === "string") notFound();
  const { detail, notFoundKey } = await panelItem(user.id, sp.item);
  return <TimelineScreen {...v} detail={detail} notFoundKey={notFoundKey} today={todayIn(user.timeZone)} />;
}
