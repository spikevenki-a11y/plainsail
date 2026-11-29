import { Suspense } from "react";
import { notFound } from "next/navigation";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { PageSkeleton } from "@/components/app/skeletons";
import { ReportsScreen } from "@/components/app/reports-screen";

type Props = { params: Promise<{ key: string }>; searchParams: Promise<{ sprint?: string }> };
export default function Page(props: Props) {
  return <Suspense fallback={<PageSkeleton rows={8} />}><Reports {...props} /></Suspense>;
}
async function Reports({ params, searchParams }: Props) {
  const [{ key }, sp, { user }] = await Promise.all([params, searchParams, requireMember()]);
  const sprint = sp.sprint && /^[0-9a-f-]{36}$/.test(sp.sprint) ? sp.sprint : undefined;
  const report = await data.getSprintReport(user.id, key, sprint);
  if (typeof report === "string") notFound();
  return <ReportsScreen report={report} />;
}
