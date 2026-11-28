import { Suspense } from "react";
import { redirect } from "next/navigation";
import * as data from "@/lib/data";
import { requireUser } from "@/lib/session";
import { OnboardingForm } from "./form";
import { Skeleton } from "@/components/ui/display";

export const metadata = { title: "Set up your team · App" };

export default function OnboardingPage() {
  return (
    <main id="main" className="min-h-dvh bg-surface px-4 py-10">
      <div className="mx-auto w-full max-w-[640px]">
        <Suspense fallback={<Skeleton className="h-[560px] w-full" />}><Content /></Suspense>
      </div>
    </main>
  );
}
async function Content() {
  const user = await requireUser();
  if ((await data.listOrgs(user.id)).length) redirect("/");
  return <OnboardingForm firstName={user.displayName.split(" ")[0]} />;
}
