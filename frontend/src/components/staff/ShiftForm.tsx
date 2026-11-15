"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/States";
import { Button } from "@/components/ui/Button";
import { Field, fieldA11y, inputClass } from "@/components/ui/Field";
import { api } from "@/lib/api-client";
import { POSITION_LABELS, SLOT_LABELS, SLOT_TIMES, type ServiceSlot, type StaffPosition, type TeamMemberView } from "@/lib/staff";
import { useAction } from "./useAction";

/** Planifier un service pour un employe. Le serveur refuse chevauchements et conges valides. */
export function ShiftForm({
  members,
  initialMember,
  initialDate,
  onDone,
  onCancel,
}: {
  members: TeamMemberView[];
  initialMember?: string;
  initialDate: string;
  onDone: (warnings: string[]) => void;
  onCancel: () => void;
}) {
  const { busy, error, fields, run } = useAction();
  const first = members.find((m) => m.membershipId === initialMember) ?? members[0];
  const [membershipId, setMembershipId] = useState(first?.membershipId ?? "");
  const [date, setDate] = useState(initialDate);
  const [slot, setSlot] = useState<ServiceSlot | "">("MIDI");
  const [startTime, setStartTime] = useState(SLOT_TIMES.MIDI.start);
  const [endTime, setEndTime] = useState(SLOT_TIMES.MIDI.end);
  const [position, setPosition] = useState<StaffPosition>(first?.position ?? "SALLE");
  const [note, setNote] = useState("");

  function pickMember(id: string) {
    setMembershipId(id);
    const m = members.find((x) => x.membershipId === id);
    if (m) setPosition(m.position);
  }
  function pickSlot(value: string) {
    const s = value as ServiceSlot | "";
    setSlot(s);
    if (s) {
      setStartTime(SLOT_TIMES[s].start);
      setEndTime(SLOT_TIMES[s].end);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const result = await run(() =>
      api<{ warnings: string[] }>("/staff/shifts", {
        method: "POST",
        body: { membershipId, date, startTime, endTime, position, ...(slot ? { slot } : {}), ...(note.trim() ? { note: note.trim() } : {}) },
      }),
    );
    if (result) onDone(result.warnings ?? []);
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {error && <Alert tone="error">{error}</Alert>}
      <Field id="sf-member" label="Employé" error={fields.membershipId} required>
        <select {...fieldA11y("sf-member", fields.membershipId)} className={inputClass} value={membershipId} onChange={(e) => pickMember(e.target.value)}>
          {members.map((m) => <option key={m.membershipId} value={m.membershipId}>{m.firstName} {m.lastName}</option>)}
        </select>
      </Field>
      <Field id="sf-date" label="Jour" error={fields.date} required>
        <input {...fieldA11y("sf-date", fields.date)} type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="sf-slot" label="Service" error={fields.slot}>
          <select {...fieldA11y("sf-slot", fields.slot)} className={inputClass} value={slot} onChange={(e) => pickSlot(e.target.value)}>
            {Object.entries(SLOT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            <option value="">Horaire libre</option>
          </select>
        </Field>
        <Field id="sf-start" label="Début" error={fields.startTime} required>
          <input {...fieldA11y("sf-start", fields.startTime)} type="time" className={inputClass} value={startTime} onChange={(e) => { setStartTime(e.target.value); setSlot(""); }} />
        </Field>
        <Field id="sf-end" label="Fin" error={fields.endTime} required>
          <input {...fieldA11y("sf-end", fields.endTime)} type="time" className={inputClass} value={endTime} onChange={(e) => { setEndTime(e.target.value); setSlot(""); }} />
        </Field>
      </div>
      <Field id="sf-position" label="Poste tenu" error={fields.position} required>
        <select {...fieldA11y("sf-position", fields.position)} className={inputClass} value={position} onChange={(e) => setPosition(e.target.value as StaffPosition)}>
          {Object.entries(POSITION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field id="sf-note" label="Note" error={fields.note}>
        <input {...fieldA11y("sf-note", fields.note)} maxLength={200} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Annuler</Button>
        <Button type="submit" loading={busy}>Planifier</Button>
      </div>
    </form>
  );
}
