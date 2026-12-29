import { Suspense } from "react";
import { notFound } from "next/navigation";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { PageSkeleton } from "@/components/app/skeletons";
import { SummaryScreen } from "@/components/app/summary-screen";
import { todayIn } from "@/lib/dates";

type Props = { params: Promise<{ key: string }> };
export default function Page(props: Props) { return <Suspense fallback={<PageSkeleton rows={8} />}><Summary {...props} /></Suspense>; }
async function Summary({ params }: Props) {
  const [{ key }, { user }] = await Promise.all([params, requireMember()]);
  const v = await data.getSummary(user.id, key);
  if (typeof v === "string") notFound();
  return <SummaryScreen {...v} today={todayIn(user.timeZone)} weekAgo={new Date(new Date().getTime() - 7 * 864e5).toISOString()} />;
}
