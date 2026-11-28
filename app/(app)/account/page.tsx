import { Suspense } from "react";
import * as data from "@/lib/data";
import { requireUser } from "@/lib/session";
import { authMode } from "@/lib/config";
import { PageSkeleton } from "@/components/app/skeletons";
import { AccountForms } from "./forms";

export const metadata = { title: "Account · App" };
export default function Page() {
  return <main id="main" className="min-h-0 flex-1 overflow-y-auto"><Suspense fallback={<PageSkeleton />}><Account /></Suspense></main>;
}
async function Account() {
  const user = await requireUser();
  const s = await data.getProfileSettings(user.id);
  if (!s) return null;
  return <AccountForms settings={s} timeZones={["UTC", ...Intl.supportedValuesOf("timeZone")]} canChangePassword={authMode() === "supabase"} />;
}
