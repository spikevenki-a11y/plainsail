import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";

type Props = { params: Promise<{ key: string }> };
export default function Page(props: Props) { return <Suspense><Go {...props} /></Suspense>; }
async function Go({ params }: Props): Promise<React.ReactNode> {
  const [{ key }, { user }] = await Promise.all([params, requireMember()]);
  const ctx = await data.getSpaceContext(user.id, key);
  if (typeof ctx === "string") notFound();
  redirect(`/s/${ctx.space.key}/${ctx.space.kind === "scrum" ? "backlog" : "board"}`);
}
