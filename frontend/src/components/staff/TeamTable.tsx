"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Alert, EmptyState } from "@/components/ui/States";
import { Field, fieldA11y, inputClass } from "@/components/ui/Field";
import { api } from "@/lib/api-client";
import { CONTRACT_LABELS, POSITION_LABELS, POSITION_STYLE, type ContractType, type StaffPosition, type TeamMemberView } from "@/lib/staff";
import { Modal } from "./Modal";
import { useAction } from "./useAction";

/** Equipe et fiches du personnel. Seul le patron (STAFF_MANAGE) modifie les fiches. */
export function TeamTable({ members, canManage }: { members: TeamMemberView[]; canManage: boolean }) {
  const [editing, setEditing] = useState<TeamMemberView | null>(null);

  if (members.length === 0) {
    return <EmptyState title="Aucun employé" description="Créez d'abord les comptes de votre équipe depuis Administration › Utilisateurs." />;
  }
  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Employé</th>
              <th className="px-4 py-3">Poste</th>
              <th className="px-4 py-3">Contrat</th>
              <th className="px-4 py-3">Heures / semaine</th>
              <th className="px-4 py-3">Congés / an</th>
              <th className="px-4 py-3">Fiche</th>
              {canManage && <th className="px-4 py-3"><span className="sr-only">Action</span></th>}
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.membershipId} className="border-t border-slate-100 align-top">
                <td className="px-4 py-3">
                  <strong>{m.firstName} {m.lastName}</strong>
                  <span className="block text-xs text-slate-600">{m.roleLabel} · {m.email}</span>
                  {m.status !== "ACTIVE" && <Badge tone="danger">Compte désactivé</Badge>}
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${POSITION_STYLE[m.position]}`}>{POSITION_LABELS[m.position]}</span>
                </td>
                <td className="px-4 py-3">{m.profile ? CONTRACT_LABELS[m.profile.contractType] : "—"}</td>
                <td className="px-4 py-3">{m.weeklyHours} h</td>
                <td className="px-4 py-3">{m.annualLeaveDays} j</td>
                <td className="px-4 py-3">{m.hasProfile ? <Badge tone="success">Complète</Badge> : <Badge tone="warning">À compléter</Badge>}</td>
                {canManage && (
                  <td className="px-4 py-3 text-right">
                    <Button variant="secondary" onClick={() => setEditing(m)}>{m.hasProfile ? "Modifier" : "Compléter"}</Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={editing !== null} title={editing ? `Fiche de ${editing.firstName} ${editing.lastName}` : ""} onClose={() => setEditing(null)}>
        {editing && <ProfileForm member={editing} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />}
      </Modal>
    </>
  );
}

function ProfileForm({ member, onDone, onCancel }: { member: TeamMemberView; onDone: () => void; onCancel: () => void }) {
  const { busy, error, fields, run } = useAction();
  const p = member.profile;
  const [position, setPosition] = useState<StaffPosition>(member.position);
  const [contractType, setContractType] = useState<ContractType>(p?.contractType ?? "CDI");
  const [hireDate, setHireDate] = useState(p?.hireDate ?? "");
  const [weeklyHours, setWeeklyHours] = useState(String(member.weeklyHours));
  const [annualLeaveDays, setAnnualLeaveDays] = useState(String(member.annualLeaveDays));
  const [notes, setNotes] = useState(p?.notes ?? "");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const done = await run(() =>
      api(`/staff/team/${member.membershipId}/profile`, {
        method: "PUT",
        body: { position, contractType, weeklyHours: Number(weeklyHours), annualLeaveDays: Number(annualLeaveDays), ...(hireDate ? { hireDate } : {}), ...(notes.trim() ? { notes: notes.trim() } : {}) },
      }),
    );
    if (done !== undefined) onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {error && <Alert tone="error">{error}</Alert>}
      <Field id="pf-position" label="Poste" error={fields.position} required>
        <select {...fieldA11y("pf-position", fields.position)} className={inputClass} value={position} onChange={(e) => setPosition(e.target.value as StaffPosition)}>
          {Object.entries(POSITION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field id="pf-contract" label="Type de contrat" error={fields.contractType} required>
        <select {...fieldA11y("pf-contract", fields.contractType)} className={inputClass} value={contractType} onChange={(e) => setContractType(e.target.value as ContractType)}>
          {Object.entries(CONTRACT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field id="pf-hours" label="Heures par semaine (contrat)" error={fields.weeklyHours} hint="Le planning signale tout dépassement." required>
        <input {...fieldA11y("pf-hours", fields.weeklyHours, "x")} type="number" min={1} max={60} step={1} className={inputClass} value={weeklyHours} onChange={(e) => setWeeklyHours(e.target.value)} />
      </Field>
      <Field id="pf-leave" label="Jours de congé payé par an" error={fields.annualLeaveDays} hint="Une demande qui dépasse le solde restant est refusée." required>
        <input {...fieldA11y("pf-leave", fields.annualLeaveDays, "x")} type="number" min={0} max={60} step={1} className={inputClass} value={annualLeaveDays} onChange={(e) => setAnnualLeaveDays(e.target.value)} />
      </Field>
      <Field id="pf-hire" label="Date d'embauche" error={fields.hireDate}>
        <input {...fieldA11y("pf-hire", fields.hireDate)} type="date" className={inputClass} value={hireDate} onChange={(e) => setHireDate(e.target.value)} />
      </Field>
      <Field id="pf-notes" label="Notes" error={fields.notes} hint="Visibles uniquement par la direction.">
        <textarea {...fieldA11y("pf-notes", fields.notes)} rows={3} maxLength={500} className={`${inputClass} py-2`} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Annuler</Button>
        <Button type="submit" loading={busy}>Enregistrer</Button>
      </div>
    </form>
  );
}
