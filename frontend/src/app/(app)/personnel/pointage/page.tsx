import type { Metadata } from "next";
import Link from "next/link";
import { EntriesTable } from "@/components/staff/EntriesTable";
import { buttonClass } from "@/components/ui/Button";
import { apiGet, requireMe } from "@/lib/api-server";
import { param } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import { addDays, todayIn, weekFromParam, weekLabel, type EntryView } from "@/lib/staff";

export const metadata: Metadata = { title: "Pointages" };

export default async function TimePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireMe();
  const today = todayIn(me.timezone);
  const week = weekFromParam(param((await searchParams).semaine), today);
  const canRead = can(me.user, Permission.STAFF_READ);
  const entries = (await apiGet<EntryView[]>(`/staff/time?from=${week}&to=${addDays(week, 6)}`)) ?? [];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={`/personnel/pointage?semaine=${addDays(week, -7)}`} className={buttonClass("secondary")} aria-label="Semaine précédente">←</Link>
        <p className="text-sm font-semibold text-slate-900 sm:min-w-64 sm:text-center">{weekLabel(week)}</p>
        <Link href={`/personnel/pointage?semaine=${addDays(week, 7)}`} className={buttonClass("secondary")} aria-label="Semaine suivante">→</Link>
        <Link href="/personnel/pointage" className={buttonClass("ghost")}>Cette semaine</Link>
      </div>
      <EntriesTable entries={entries} timezone={me.timezone} canManage={can(me.user, Permission.STAFF_MANAGE)} showNames={canRead} />
    </>
  );
}
