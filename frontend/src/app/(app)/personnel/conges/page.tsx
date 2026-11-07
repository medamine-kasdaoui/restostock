import type { Metadata } from "next";
import { LeavesPanel } from "@/components/staff/LeavesPanel";
import { apiGet, requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";
import { todayIn, type LeaveBalanceView, type LeaveView } from "@/lib/staff";

export const metadata: Metadata = { title: "Congés" };

export default async function LeavesPage() {
  const me = await requireMe();
  const [leaves, balances] = await Promise.all([apiGet<LeaveView[]>("/staff/leaves"), apiGet<LeaveBalanceView[]>("/staff/leaves/balances")]);
  return <LeavesPanel leaves={leaves ?? []} balances={balances ?? []} canManage={can(me.user, Permission.STAFF_MANAGE)} myMembershipId={me.user.membershipId} today={todayIn(me.timezone)} />;
}
