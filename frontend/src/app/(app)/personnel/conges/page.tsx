import type { Metadata } from "next";
import { LeavesPanel } from "@/components/staff/LeavesPanel";
import { apiGet, requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";
import { todayIn, type LeaveView } from "@/lib/staff";

export const metadata: Metadata = { title: "Congés" };

export default async function LeavesPage() {
  const me = await requireMe();
  const leaves = (await apiGet<LeaveView[]>("/staff/leaves")) ?? [];
  return <LeavesPanel leaves={leaves} canManage={can(me.user, Permission.STAFF_MANAGE)} myMembershipId={me.user.membershipId} today={todayIn(me.timezone)} />;
}
