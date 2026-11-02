import type { Metadata } from "next";
import { AnomaliesPanel } from "@/components/staff/AnomaliesPanel";
import { DashboardView } from "@/components/staff/DashboardView";
import { MyDayCard } from "@/components/staff/MyDayCard";
import { Alert } from "@/components/ui/States";
import { apiGet, requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";
import { addDays, type DashboardResponse, type MyDayResponse } from "@/lib/staff";

export const metadata: Metadata = { title: "Personnel et planning" };

export default async function PersonnelHome() {
  const me = await requireMe();
  const canRead = can(me.user, Permission.STAFF_READ);
  const [mine, dashboard] = await Promise.all([
    apiGet<MyDayResponse>("/staff/me"),
    canRead ? apiGet<DashboardResponse>("/staff/dashboard") : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      {/* Le patron dirige : il ne pointe pas, donc pas de carte de pointage pour lui. */}
      {mine?.canClockIn && <MyDayCard data={mine} />}
      {!mine && !canRead && <Alert tone="info">Votre compte n&apos;est rattaché à aucune équipe : le pointage n&apos;est pas disponible.</Alert>}
      {canRead && dashboard && <DashboardView data={dashboard} />}
      {can(me.user, Permission.STAFF_MANAGE) && dashboard && <AnomaliesPanel from={addDays(dashboard.date, -6)} to={dashboard.date} />}
    </div>
  );
}
