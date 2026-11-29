import { Suspense } from "react";
import { notFound } from "next/navigation";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { PageSkeleton } from "@/components/app/skeletons";
import { SpaceSettings } from "@/components/app/space-settings";

type Props = { params: Promise<{ key: string }> };
export default function Page(props: Props) {
  return <Suspense fallback={<PageSkeleton />}><Settings {...props} /></Suspense>;
}
async function Settings({ params }: Props) {
  const [{ key }, { user }] = await Promise.all([params, requireMember()]);
  const s = await data.getSpaceSettings(user.id, key);
  if (typeof s === "string") notFound();
  return <SpaceSettings ctx={s.ctx} people={s.people} me={user.id} />;
}
