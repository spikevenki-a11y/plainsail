import { Suspense } from "react";
import { notFound } from "next/navigation";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { PageSkeleton } from "@/components/app/skeletons";
import { WorkflowSettings } from "@/components/app/workflow-settings";

type Props = { params: Promise<{ key: string }> };
export default function Page(props: Props) { return <Suspense fallback={<PageSkeleton />}><Workflow {...props} /></Suspense>; }
async function Workflow({ params }: Props) {
  const [{ key }, { user }] = await Promise.all([params, requireMember()]);
  const v = await data.getWorkflow(user.id, key);
  if (typeof v === "string") notFound();
  return <WorkflowSettings {...v} />;
}
