import { Suspense } from "react";
import { notFound } from "next/navigation";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { PageSkeleton } from "@/components/app/skeletons";
import { CalendarScreen } from "@/components/app/calendar-screen";
import { panelItem } from "@/lib/page-data";
import { todayIn } from "@/lib/dates";

type Props = { params: Promise<{ key: string }>; searchParams: Promise<{ item?: string }> };
export default function Page(props: Props) { return <Suspense fallback={<PageSkeleton rows={8} />}><Calendar {...props} /></Suspense>; }
async function Calendar({ params, searchParams }: Props) {
  const [{ key }, sp, { user }] = await Promise.all([params, searchParams, requireMember()]);
  const v = await data.listItems(user.id, key);
  if (typeof v === "string") notFound();
  const { detail, notFoundKey } = await panelItem(user.id, sp.item);
  return <CalendarScreen {...v} detail={detail} notFoundKey={notFoundKey} me={user.id} today={todayIn(user.timeZone)} />;
}
