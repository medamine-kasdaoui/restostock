import type { Metadata } from "next";
import { PlanningBoard } from "@/components/staff/PlanningBoard";
import { apiGet, requireMe } from "@/lib/api-server";
import { param } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import { addDays, todayIn, weekFromParam, type ShiftsResponse, type TeamMemberView } from "@/lib/staff";

export const metadata: Metadata = { title: "Planning" };

export default async function PlanningPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireMe();
  const today = todayIn(me.timezone);
  const week = weekFromParam(param((await searchParams).semaine), today);
  const canRead = can(me.user, Permission.STAFF_READ);

  const [data, team] = await Promise.all([
    apiGet<ShiftsResponse>(`/staff/shifts?from=${week}&to=${addDays(week, 6)}`),
    canRead ? apiGet<TeamMemberView[]>("/staff/team") : Promise.resolve([] as TeamMemberView[]),
  ]);

  return (
    <PlanningBoard
      key={week}
      week={week}
      today={today}
      members={team ?? []}
      shifts={(data?.shifts ?? []).filter((s) => s.status === "PLANNED")}
      leaves={data?.leaves ?? []}
      canManage={can(me.user, Permission.STAFF_MANAGE)}
    />
  );
}
