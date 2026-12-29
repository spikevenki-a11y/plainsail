import { Suspense } from "react";
import { notFound } from "next/navigation";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { PageSkeleton } from "@/components/app/skeletons";
import { BoardSettings } from "@/components/app/workflow-settings";

type Props = { params: Promise<{ key: string }> };
export default function Page(props: Props) { return <Suspense fallback={<PageSkeleton />}><Board {...props} /></Suspense>; }
async function Board({ params }: Props) {
  const [{ key }, { user }] = await Promise.all([params, requireMember()]);
  const v = await data.getSpaceContext(user.id, key);
  if (typeof v === "string") notFound();
  return <BoardSettings ctx={v} />;
}
