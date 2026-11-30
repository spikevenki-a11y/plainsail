import { Suspense } from "react";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { InviteForm } from "@/components/app/invite-form";
import { PeopleRoles } from "@/components/app/people-roles";
import { PageSkeleton } from "@/components/app/skeletons";


export default function Page() {
  return <main id="main" className="min-h-0 flex-1 overflow-y-auto"><Suspense fallback={<PageSkeleton />}><People /></Suspense></main>;
}
async function People() {
  const { user, org } = await requireMember();
  const p = await data.listPeople(user.id, org.id);
  if (!p) return null;
  const admin = p.myRole === "owner" || p.myRole === "admin";
  const used = p.members.length + p.invites.length;
  return (
    <div className="mx-auto w-full max-w-content-max px-4 py-6 sm:px-6">
      <h1 className="text-lg font-semibold">People in {org.name}</h1>
      <p className="mt-1 text-fg-muted">{used} of {org.seatLimit} seats used on the Free plan.</p>
      {admin ? <InviteForm orgId={org.id} paidPlan={org.plan !== "free"} /> : <p className="mt-4 rounded-sm bg-info-subtle px-3 py-2 text-fg-info">Only admins can invite people. Ask {p.members.find((m) => m.role === "owner")?.user.displayName ?? "an owner"}.</p>}
      <div className="mt-6">
        <PeopleRoles orgId={org.id} me={user.id} myRole={p.myRole} members={p.members.map((m) => ({ userId: m.userId, role: m.role, user: m.user }))} invites={p.invites.map((i) => ({ id: i.id, email: i.email, createdAt: i.createdAt }))} />
      </div>
    </div>
  );
}
