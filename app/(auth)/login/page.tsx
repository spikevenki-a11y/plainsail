import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import * as data from "@/lib/data";
import { currentUser } from "@/lib/session";
import { LoginForms } from "./forms";
import { Skeleton } from "@/components/ui/display";

export const metadata = { title: "Sign in · App" };

export default function LoginPage() {
  return (
    <main id="main" className="flex min-h-dvh items-start justify-center bg-surface px-4 py-12 sm:items-center">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex items-center justify-center gap-2 text-lg font-semibold">
          <span className="flex size-8 items-center justify-center rounded-sm bg-accent text-on-accent" aria-hidden>A</span> App
        </div>
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <Content />
        </Suspense>
      </div>
    </main>
  );
}

async function Content() {
  await connection();
  if (await currentUser()) redirect("/");
  const demo = await data.listDemoUsers();
  return <LoginForms demo={demo.map((u) => ({ id: u.id, displayName: u.displayName, email: u.email, role: u.role }))} />;
}
