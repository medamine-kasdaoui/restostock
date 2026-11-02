import type { Metadata } from "next";
import { TeamTable } from "@/components/staff/TeamTable";
import { Forbidden } from "@/components/ui/States";
import { apiGet, requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";
import type { TeamMemberView } from "@/lib/staff";

export const metadata: Metadata = { title: "Équipe" };

export default async function TeamPage() {
  const me = await requireMe();
  if (!can(me.user, Permission.STAFF_READ)) return <Forbidden />;
  const team = await apiGet<TeamMemberView[]>("/staff/team");
  return <TeamTable members={team ?? []} canManage={can(me.user, Permission.STAFF_MANAGE)} />;
}
