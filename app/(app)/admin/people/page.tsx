import { Suspense } from "react";
import { RelTime } from "@/components/ui/time";
import * as data from "@/lib/data";
import { requireMember } from "@/lib/session";
import { Avatar, Badge } from "@/components/ui/display";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { InviteForm } from "@/components/app/invite-form";
import { PageSkeleton } from "@/components/app/skeletons";

const roleName = { owner: "Owner", admin: "Admin", member: "Member", guest: "Guest" } as const;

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
      {admin ? <InviteForm orgId={org.id} /> : <p className="mt-4 rounded-sm bg-info-subtle px-3 py-2 text-fg-info">Only admins can invite people. Ask {p.members.find((m) => m.role === "owner")?.user.displayName ?? "an owner"}.</p>}
      <div className="mt-6">
        <Table label="Members">
          <thead><tr><Th>Name</Th><Th className="max-sm:hidden">Email</Th><Th>Role</Th></tr></thead>
          <tbody>
            {p.members.map((m) => (
              <Tr key={m.userId}>
                <Td><span className="flex items-center gap-2"><Avatar name={m.user.displayName} size={32} />{m.user.displayName}{m.userId === user.id && <Badge>You</Badge>}</span></Td>
                <Td className="max-sm:hidden text-fg-muted">{m.user.email}</Td>
                <Td>{roleName[m.role]}</Td>
              </Tr>
            ))}
            {p.invites.map((i) => (
              <Tr key={i.id}>
                <Td><span className="flex items-center gap-2"><Avatar name={null} size={32} /><span className="text-fg-muted">{i.email}</span></span></Td>
                <Td className="max-sm:hidden text-fg-muted">Invited <RelTime iso={i.createdAt} /></Td>
                <Td><Badge tone="warning">Invite pending</Badge></Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </div>
    </div>
  );
}
