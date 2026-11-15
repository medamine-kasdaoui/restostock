"use client";

import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Alert } from "@/components/ui/States";
import { api } from "@/lib/api-client";
import { dateTimeIn, formatMinutes, POSITION_LABELS, SLOT_LABELS, timeIn, type EntryView, type MyDayResponse } from "@/lib/staff";
import { useAction } from "./useAction";

/** Ma journee : pointer arrivee / depart, mes services du jour, mes derniers pointages. */
export function MyDayCard({ data }: { data: MyDayResponse }) {
  const { busy, error, run } = useAction();
  const open = data.openEntry;

  return (
    <Card>
      <CardTitle action={open ? <Badge tone="success">En poste</Badge> : <Badge>Hors poste</Badge>}>Mon pointage</CardTitle>
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {open ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-700">
              Arrivée pointée à <strong>{timeIn(open.clockInAt, data.timezone)}</strong> ({formatMinutes(open.minutes)} de présence).
            </p>
            <Button variant="danger" loading={busy} onClick={() => run(() => api("/staff/time/clock-out", { method: "POST" }))}>
              Pointer mon départ
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-700">Vous n&apos;avez pas de session de pointage en cours.</p>
            <Button loading={busy} onClick={() => run(() => api("/staff/time/clock-in", { method: "POST" }))}>
              Pointer mon arrivée
            </Button>
          </div>
        )}

        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Mes services aujourd&apos;hui</h3>
          {data.todayShifts.length === 0 ? (
            <p className="text-sm text-slate-600">Aucun service prévu aujourd&apos;hui.</p>
          ) : (
            <ul className="space-y-2">
              {data.todayShifts.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  <strong>{s.startTime} – {s.endTime}</strong>
                  <span className="text-slate-600">{POSITION_LABELS[s.position]}{s.slot ? ` · ${SLOT_LABELS[s.slot]}` : ""}</span>
                  {s.note && <span className="text-slate-500">· {s.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <RecentEntries entries={data.recent} timezone={data.timezone} />
      </div>
    </Card>
  );
}

function RecentEntries({ entries, timezone }: { entries: EntryView[]; timezone: string }) {
  if (entries.length === 0) return null;
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-slate-800">Mes derniers pointages</h3>
      <ul className="divide-y divide-slate-100 text-sm">
        {entries.slice(0, 5).map((e) => (
          <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              {dateTimeIn(e.clockInAt, timezone)} → {e.clockOutAt ? timeIn(e.clockOutAt, timezone) : "en cours"}
            </span>
            <span className="flex items-center gap-2 text-slate-600">
              {formatMinutes(e.minutes)}
              {e.correctionNote && <Badge tone="info">Corrigé</Badge>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
