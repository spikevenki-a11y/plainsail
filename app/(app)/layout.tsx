import { Suspense } from "react";
import { requireMember } from "@/lib/session";
import * as data from "@/lib/data";
import { AppShell } from "@/components/app/app-shell";
import { ShellSkeleton } from "@/components/app/skeletons";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const { user, org } = await requireMember();
  const [notifications, targets] = await Promise.all([data.listNotifications(user.id), data.createTargets(user.id)]);
  return (
    <div className="flex h-dvh flex-col">
      <AppShell user={user} orgName={org.name} notifications={notifications} targets={targets}>
        {children}
      </AppShell>
    </div>
  );
}
