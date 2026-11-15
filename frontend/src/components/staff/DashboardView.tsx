import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatCard } from "@/components/ui/States";
import { formatMinutes, POSITION_LABELS, timeIn, LEAVE_TYPE_LABELS, type DashboardResponse, type LeaveType, type StaffPosition } from "@/lib/staff";

/** Tableau de bord du jour (patron et chef) : qui est la, qui est attendu, qui est absent, heures de la semaine. */
export function DashboardView({ data }: { data: DashboardResponse }) {
  const tz = data.timezone;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="En poste maintenant" value={data.onDuty.length} hint={`sur ${data.headcount} personne(s) dans l'équipe`} />
        <StatCard label="Attendus aujourd'hui" value={data.expectedToday.length} hint={`${data.expectedToday.filter((e) => e.arrived).length} déjà arrivé(s)`} />
        <StatCard label="Absents aujourd'hui" value={data.absentToday.length} hint="Congés ou arrêts validés" />
        <StatCard label="Taux de présence (30 j)" value={data.presenceRate30d === null ? "—" : `${data.presenceRate30d} %`} hint="Services terminés où la personne s'est présentée" />
      </div>

      {(data.pendingLeaves > 0 || data.late.length > 0) && (
        <div className="flex flex-wrap gap-3">
          {data.pendingLeaves > 0 && (
            <Link href="/personnel/conges" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-900 hover:bg-amber-100">
              {data.pendingLeaves} demande(s) de congé à traiter →
            </Link>
          )}
          {data.late.map((l) => (
            <span key={l.membershipId} className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-900">
              {l.name} : {l.minutes} min de retard (service à {l.startTime})
            </span>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>Services du jour</CardTitle>
          {data.expectedToday.length === 0 ? (
            <p className="text-sm text-slate-600">Aucun service planifié aujourd&apos;hui.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {data.expectedToday.map((e, i) => (
                <li key={`${e.membershipId}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <strong>{e.name}</strong>
                    <span className="block text-slate-600">{e.startTime} – {e.endTime} · {POSITION_LABELS[e.position as StaffPosition] ?? e.position}</span>
                  </span>
                  {e.arrived ? <Badge tone="success">Arrivé</Badge> : <Badge tone="warning">Pas encore arrivé</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle>Présents et absents</CardTitle>
          <h3 className="mb-1 text-sm font-semibold text-slate-800">En poste</h3>
          {data.onDuty.length === 0 ? (
            <p className="mb-3 text-sm text-slate-600">Personne n&apos;a pointé son arrivée.</p>
          ) : (
            <ul className="mb-3 space-y-1 text-sm">
              {data.onDuty.map((p) => (
                <li key={p.membershipId}>{p.name} <span className="text-slate-600">· depuis {timeIn(p.since, tz)}</span></li>
              ))}
            </ul>
          )}
          <h3 className="mb-1 text-sm font-semibold text-slate-800">Absents (congés validés)</h3>
          {data.absentToday.length === 0 ? (
            <p className="text-sm text-slate-600">Aucun absent aujourd&apos;hui.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {data.absentToday.map((p) => (
                <li key={p.membershipId}>{p.name} <span className="text-slate-600">· {LEAVE_TYPE_LABELS[p.leaveType as LeaveType] ?? p.leaveType}</span></li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <CardTitle>Heures de la semaine</CardTitle>
        {data.hoursThisWeek.length === 0 ? (
          <p className="text-sm text-slate-600">Aucune donnée cette semaine.</p>
        ) : (
          <ul className="space-y-3">
            {data.hoursThisWeek.map((h) => {
              const scale = Math.max(h.contractMinutes, h.plannedMinutes, h.workedMinutes, 1);
              return (
                <li key={h.membershipId} className="text-sm">
                  <div className="mb-1 flex flex-wrap justify-between gap-2">
                    <strong>{h.name}</strong>
                    <span className="text-slate-600">
                      {formatMinutes(h.workedMinutes)} travaillées · {formatMinutes(h.plannedMinutes)} planifiées · contrat {formatMinutes(h.contractMinutes)}
                    </span>
                  </div>
                  <div className="relative h-2.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${h.name} : ${formatMinutes(h.workedMinutes)} travaillées sur ${formatMinutes(h.plannedMinutes)} planifiées`}>
                    <div className="absolute inset-y-0 left-0 bg-brand-200" style={{ width: `${(h.plannedMinutes / scale) * 100}%` }} />
                    <div className="absolute inset-y-0 left-0 bg-brand-700" style={{ width: `${(h.workedMinutes / scale) * 100}%` }} />
                    <div className="absolute inset-y-0 w-0.5 bg-slate-700" style={{ left: `${(h.contractMinutes / scale) * 100}%` }} title="Volume du contrat" />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">Foncé : heures pointées · clair : heures planifiées · trait : volume du contrat.</p>
      </Card>
    </div>
  );
}
