"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, fieldA11y, inputClass } from "@/components/ui/Field";
import { Alert, EmptyState } from "@/components/ui/States";
import { api } from "@/lib/api-client";
import { dateTimeIn, dayLabel, formatMinutes, timeIn, toZonedParts, zonedToIso, type EntryView } from "@/lib/staff";
import { Modal } from "./Modal";
import { useAction } from "./useAction";

/** Pointages de la semaine. Le patron corrige un pointage en indiquant obligatoirement la raison (tracee dans l'historique). */
export function EntriesTable({ entries, timezone, canManage, showNames }: { entries: EntryView[]; timezone: string; canManage: boolean; showNames: boolean }) {
  const [editing, setEditing] = useState<EntryView | null>(null);

  const totals = new Map<string, { name: string; minutes: number }>();
  for (const e of entries) {
    const t = totals.get(e.membershipId) ?? { name: e.memberName, minutes: 0 };
    t.minutes += e.minutes;
    totals.set(e.membershipId, t);
  }

  if (entries.length === 0) return <EmptyState title="Aucun pointage cette semaine" description="Les arrivées et départs pointés apparaîtront ici." />;

  return (
    <>
      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {[...totals.entries()].map(([id, t]) => (
          <div key={id} className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="text-sm text-slate-600">{showNames ? t.name : "Mes heures"}</p>
            <p className="text-xl font-bold text-slate-900">{formatMinutes(t.minutes)}</p>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Jour</th>
              {showNames && <th className="px-4 py-3">Employé</th>}
              <th className="px-4 py-3">Arrivée</th>
              <th className="px-4 py-3">Départ</th>
              <th className="px-4 py-3">Durée</th>
              <th className="px-4 py-3">État</th>
              {canManage && <th className="px-4 py-3"><span className="sr-only">Action</span></th>}
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="border-t border-slate-100">
                <td className="px-4 py-3">{dayLabel(e.date)}</td>
                {showNames && <td className="px-4 py-3">{e.memberName}</td>}
                <td className="px-4 py-3">{timeIn(e.clockInAt, timezone)}</td>
                <td className="px-4 py-3">{e.clockOutAt ? timeIn(e.clockOutAt, timezone) : "—"}</td>
                <td className="px-4 py-3">{formatMinutes(e.minutes)}</td>
                <td className="px-4 py-3">
                  <span className="flex flex-wrap gap-1">
                    {e.open ? <Badge tone="success">En cours</Badge> : <Badge>Terminé</Badge>}
                    {e.correctionNote && <span title={e.correctionNote}><Badge tone="info">Corrigé</Badge></span>}
                  </span>
                  {e.correctionNote && <span className="block text-xs text-slate-600">Raison : {e.correctionNote}</span>}
                </td>
                {canManage && (
                  <td className="px-4 py-3 text-right">
                    <Button variant="secondary" onClick={() => setEditing(e)}>Corriger</Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={editing !== null} title="Corriger un pointage" onClose={() => setEditing(null)}>
        {editing && <CorrectionForm entry={editing} timezone={timezone} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />}
      </Modal>
    </>
  );
}

function CorrectionForm({ entry, timezone, onDone, onCancel }: { entry: EntryView; timezone: string; onDone: () => void; onCancel: () => void }) {
  const { busy, error, fields, run } = useAction();
  const inParts = toZonedParts(entry.clockInAt, timezone);
  const outParts = entry.clockOutAt ? toZonedParts(entry.clockOutAt, timezone) : null;
  const [inDate, setInDate] = useState(inParts.date);
  const [inTime, setInTime] = useState(inParts.time);
  const [outDate, setOutDate] = useState(outParts?.date ?? inParts.date);
  const [outTime, setOutTime] = useState(outParts?.time ?? "");
  const [note, setNote] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const done = await run(() =>
      api(`/staff/time/${entry.id}`, {
        method: "PATCH",
        body: {
          clockInAt: zonedToIso(inDate, inTime, timezone),
          ...(outTime ? { clockOutAt: zonedToIso(outDate, outTime, timezone) } : {}),
          note: note.trim(),
        },
      }),
    );
    if (done !== undefined) onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="text-sm text-slate-700">{entry.memberName} · pointé le {dateTimeIn(entry.clockInAt, timezone)} (heure du restaurant)</p>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="ce-in-date" label="Jour d'arrivée" error={fields.clockInAt} required>
          <input {...fieldA11y("ce-in-date", fields.clockInAt)} type="date" className={inputClass} value={inDate} onChange={(e) => setInDate(e.target.value)} />
        </Field>
        <Field id="ce-in-time" label="Heure d'arrivée" required>
          <input id="ce-in-time" type="time" className={inputClass} value={inTime} onChange={(e) => setInTime(e.target.value)} />
        </Field>
        <Field id="ce-out-date" label="Jour de départ" error={fields.clockOutAt}>
          <input {...fieldA11y("ce-out-date", fields.clockOutAt)} type="date" className={inputClass} value={outDate} onChange={(e) => setOutDate(e.target.value)} />
        </Field>
        <Field id="ce-out-time" label="Heure de départ" hint="Laissez vide si la personne est encore en poste.">
          <input id="ce-out-time" type="time" className={inputClass} value={outTime} onChange={(e) => setOutTime(e.target.value)} />
        </Field>
      </div>
      <Field id="ce-note" label="Raison de la correction" error={fields.note} required>
        <input {...fieldA11y("ce-note", fields.note)} maxLength={200} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. oubli de pointage du départ" />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Annuler</Button>
        <Button type="submit" loading={busy}>Enregistrer la correction</Button>
      </div>
    </form>
  );
}
