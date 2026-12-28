"use client";
import { useState, useTransition } from "react";
import { Trash2, MailX } from "lucide-react";
import { Avatar, Badge } from "@/components/ui/display";
import { Button, IconButton } from "@/components/ui/button";
import { Modal, Select } from "@/components/ui/overlays";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { RelTime } from "@/components/ui/time";
import { useToast } from "@/components/ui/toast";
import { removeOrgMember, revokeInvite, setOrgRole } from "@/lib/client-actions";
import type { OrgRole, User } from "@/lib/data/types";

const roleName: Record<OrgRole, string> = { owner: "Owner", admin: "Admin", member: "Member", guest: "Guest" };
type Member = { userId: string; role: OrgRole; user: User };
type Invite = { id: string; email: string; createdAt: string };

export function PeopleRoles({ orgId, members, invites, me, myRole }: { orgId: string; members: Member[]; invites: Invite[]; me: string; myRole: OrgRole }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [removing, setRemoving] = useState<Member | null>(null);
  const admin = myRole === "owner" || myRole === "admin";
  const owners = members.filter((m) => m.role === "owner").length;
  const options = () => (["owner", "admin", "member", "guest"] as const)
    .filter((r) => myRole === "owner" || r !== "owner")
    .map((r) => ({ value: r, label: roleName[r] }));
  const canEdit = (m: Member) => admin && (myRole === "owner" || m.role !== "owner") && !(m.role === "owner" && owners === 1);
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => start(async () => {
    const r = await fn();
    toast(r.ok ? { tone: "success", title: ok } : { tone: "error", title: "Couldn’t save that", body: r.error });
  });
  return (
    <>
      <Table label="Members">
        <thead><tr><Th>Name</Th><Th className="max-sm:hidden">Email</Th><Th>Role</Th><Th className="w-12"><span className="sr-only">Remove</span></Th></tr></thead>
        <tbody>
          {members.map((m) => (
            <Tr key={m.userId}>
              <Td><span className="flex items-center gap-2"><Avatar name={m.user.displayName} size={32} /><span className="truncate">{m.user.displayName}</span>{m.userId === me && <Badge>You</Badge>}</span></Td>
              <Td className="max-sm:hidden text-fg-muted">{m.user.email}</Td>
              <Td className="w-40">
                {canEdit(m) ? (
                  <Select label={`Team role for ${m.user.displayName}`} size="sm" value={m.role}
                    onValueChange={(v) => act(() => setOrgRole(orgId, m.userId, v as OrgRole), v === "owner" ? `${m.user.displayName} is now an owner` : `${m.user.displayName} is now ${roleName[v as OrgRole].toLowerCase()}`)} options={options()} />
                ) : <span title={m.role === "owner" && owners === 1 ? "The only owner. Make someone else an owner first." : undefined}>{roleName[m.role]}</span>}
              </Td>
              <Td>{canEdit(m) && m.userId !== me && <IconButton label={`Remove ${m.user.displayName} from the team`} icon={<Trash2 />} size="sm" onClick={() => setRemoving(m)} />}</Td>
            </Tr>
          ))}
          {invites.map((i) => (
            <Tr key={i.id}>
              <Td><span className="flex items-center gap-2"><Avatar name={null} size={32} /><span className="truncate text-fg-muted">{i.email}</span></span></Td>
              <Td className="max-sm:hidden text-fg-muted">Invited <RelTime iso={i.createdAt} /></Td>
              <Td><Badge tone="warning">Invite pending</Badge></Td>
              <Td>{admin && <IconButton label={`Cancel the invite for ${i.email}`} icon={<MailX />} size="sm" onClick={() => act(() => revokeInvite(i.id), `Invite for ${i.email} cancelled`)} />}</Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      {removing && (
        <Modal open onOpenChange={(o) => !o && setRemoving(null)} title={`Remove ${removing.user.displayName}?`} size="sm"
          description="They lose access to every project in this team right away. Their items and comments stay."
          footer={<><Button variant="ghost" onClick={() => setRemoving(null)}>Cancel</Button>
            <Button variant="danger" loading={pending} onClick={() => { const m = removing; setRemoving(null); act(() => removeOrgMember(orgId, m.userId), `${m.user.displayName} removed from the team`); }}>Remove</Button></>}>
          <p className="text-fg-muted">You can invite them again later.</p>
        </Modal>
      )}
    </>
  );
}
