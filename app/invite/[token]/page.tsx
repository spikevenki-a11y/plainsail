import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import * as data from "@/lib/data";
import { currentUserId } from "@/lib/session";
import { buttonStyles } from "@/components/ui/button";

type Props = { params: Promise<{ token: string }> };
export default function Page(props: Props) {
  return <main id="main" className="flex min-h-dvh items-center justify-center bg-surface p-4"><Suspense><Accept {...props} /></Suspense></main>;
}
async function Accept({ params }: Props) {
  const { token } = await params;
  const uid = await currentUserId();
  if (!uid) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}&invite=1`);
  const r = await data.acceptInvite(uid, token);
  if (r.ok) redirect(`/?joined=${encodeURIComponent(r.data.orgName)}`);
  return (
    <div className="max-w-[420px] rounded-md bg-bg p-6 text-center shadow-card">
      <h1 className="text-lg font-semibold">We couldn’t use this invite</h1>
      <p className="mt-2 text-fg-muted">{r.error}</p>
      <Link href="/" className={buttonStyles({ variant: "primary", className: "mt-4" })}>Go home</Link>
    </div>
  );
}
