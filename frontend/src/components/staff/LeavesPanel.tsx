"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Field, fieldA11y, inputClass } from "@/components/ui/Field";
import { Alert, EmptyState } from "@/components/ui/States";
import { api, ApiError } from "@/lib/api-client";
import {
  dayLabel, IMPACT_LABELS, LEAVE_STATUS_LABELS, LEAVE_STATUS_TONE, LEAVE_TYPE_LABELS, POSITION_LABELS, SLOT_LABELS,
  type LeaveBalanceView, type LeaveImpactResponse, type LeaveType, type LeaveView,
} from "@/lib/staff";
import { Modal } from "./Modal";
import { useAction } from "./useAction";

/** Conges et absences : chacun demande les siens ; le patron valide ou refuse (avec une raison). */
export function LeavesPanel({ leaves, balances, canManage, myMembershipId, today }: { leaves: LeaveView[]; balances: LeaveBalanceView[]; canManage: boolean; myMembershipId: string | null; today: string }) {
  const [rejecting, setRejecting] = useState<LeaveView | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "warning"; text: string } | null>(null);
  const act = useAction();

  const pending = leaves.filter((l) => l.status === "PENDING");
  const others = leaves.filter((l) => l.status !== "PENDING");

  function conflictNotice(l: LeaveView, verb: string) {
    const n = l.conflictingShifts ?? 0;
    setNotice(
      n > 0
        ? { tone: "warning", text: `${verb}. ${n} service(s) restent planifiés pendant ce congé : réaffectez-les depuis le planning.` }
        : { tone: "success", text: `${verb}.` },
    );
  }

  async function approve(l: LeaveView) {
    setNotice(null);
    const r = await act.run(() => api<LeaveView>(`/staff/leaves/${l.id}/approve`, { method: "POST", body: {} }));
    if (r) conflictNotice(r, "Congé validé");
  }
  async function cancel(l: LeaveView) {
    setNotice(null);
    const r = await act.run(() => api<LeaveView>(`/staff/leaves/${l.id}/cancel`, { method: "POST", body: {} }));
    if (r) setNotice({ tone: "success", text: "Demande annulée." });
  }

  function row(l: LeaveView) {
    const mine = l.membershipId === myMembershipId;
    const canDecide = canManage && !mine && l.status === "PENDING";
    const canCancel = (mine || canManage) && (l.status === "PENDING" || (l.status === "APPROVED" && l.endDate >= today && (canManage || l.startDate > today)));
    return (
      <li key={l.id} className="space-y-2 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm">
            <strong>{l.memberName}</strong>
            <span className="text-slate-700"> · {LEAVE_TYPE_LABELS[l.type]} · {l.days} jour(s)</span>
            <span className="block text-slate-600">{dayLabel(l.startDate)} → {dayLabel(l.endDate)}</span>
          </div>
          <Badge tone={LEAVE_STATUS_TONE[l.status]}>{LEAVE_STATUS_LABELS[l.status]}</Badge>
        </div>
        {l.reason && <p className="text-sm text-slate-700">Motif : {l.reason}</p>}
        {l.decidedByName && <p className="text-xs text-slate-500">Décision de {l.decidedByName}{l.decisionNote ? ` — ${l.decisionNote}` : ""}</p>}
        {canDecide && <ImpactBox leaveId={l.id} />}
        {(canDecide || canCancel) && (
          <div className="flex flex-wrap gap-2">
            {canDecide && <Button loading={act.busy} onClick={() => approve(l)}>Valider</Button>}
            {canDecide && <Button variant="secondary" disabled={act.busy} onClick={() => { act.setError(null); setRejecting(l); }}>Refuser</Button>}
            {canCancel && <Button variant="ghost" disabled={act.busy} onClick={() => cancel(l)}>Annuler la demande</Button>}
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <Balances balances={canManage ? balances : balances.filter((b) => b.membershipId === myMembershipId)} team={canManage} />
      {!canManage && <RequestForm today={today} onNotice={setNotice} />}
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {act.error && !rejecting && <Alert tone="error">{act.error}</Alert>}

      {leaves.length === 0 ? (
        <EmptyState title="Aucune demande de congé" description="Les demandes apparaîtront ici avec leur statut." />
      ) : (
        <>
          {pending.length > 0 && (
            <Card>
              <CardTitle>{canManage ? "À traiter" : "En attente de validation"} ({pending.length})</CardTitle>
              <ul className="divide-y divide-slate-100">{pending.map(row)}</ul>
            </Card>
          )}
          {others.length > 0 && (
            <Card>
              <CardTitle>Historique</CardTitle>
              <ul className="divide-y divide-slate-100">{others.map(row)}</ul>
            </Card>
          )}
        </>
      )}

      <Modal open={rejecting !== null} title="Refuser la demande" onClose={() => setRejecting(null)}>
        {rejecting && <RejectForm leave={rejecting} onDone={() => { setNotice({ tone: "success", text: "Demande refusée." }); setRejecting(null); }} onCancel={() => setRejecting(null)} />}
      </Modal>
    </div>
  );
}

function RequestForm({ today, onNotice }: { today: string; onNotice: (n: { tone: "success" | "warning"; text: string }) => void }) {
  const { busy, error, fields, run } = useAction();
  const [type, setType] = useState<LeaveType>("CONGE_PAYE");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [reason, setReason] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await run(() => api<LeaveView>("/staff/leaves", { method: "POST", body: { type, startDate, endDate, ...(reason.trim() ? { reason: reason.trim() } : {}) } }));
    if (r) {
      setReason("");
      const n = r.conflictingShifts ?? 0;
      onNotice({
        tone: n > 0 && r.status === "APPROVED" ? "warning" : "success",
        text: r.status === "APPROVED"
          ? `Congé enregistré et validé.${n > 0 ? ` ${n} service(s) planifié(s) pendant cette période sont à réaffecter.` : ""}`
          : "Demande envoyée. Le patron doit la valider.",
      });
    }
  }

  return (
    <Card>
      <CardTitle>Demander un congé ou une absence</CardTitle>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="lr-type" label="Type" error={fields.type} required>
            <select {...fieldA11y("lr-type", fields.type)} className={inputClass} value={type} onChange={(e) => setType(e.target.value as LeaveType)}>
              {Object.entries(LEAVE_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field id="lr-start" label="Du" error={fields.startDate} required>
            <input {...fieldA11y("lr-start", fields.startDate)} type="date" className={inputClass} value={startDate} onChange={(e) => { setStartDate(e.target.value); if (e.target.value > endDate) setEndDate(e.target.value); }} />
          </Field>
          <Field id="lr-end" label="Au (inclus)" error={fields.endDate} required>
            <input {...fieldA11y("lr-end", fields.endDate)} type="date" min={startDate} className={inputClass} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
        </div>
        <Field id="lr-reason" label="Motif (facultatif)" error={fields.reason}>
          <input {...fieldA11y("lr-reason", fields.reason)} maxLength={300} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Button type="submit" loading={busy}>Envoyer la demande</Button>
      </form>
    </Card>
  );
}

function RejectForm({ leave, onDone, onCancel }: { leave: LeaveView; onDone: () => void; onCancel: () => void }) {
  const { busy, error, fields, run } = useAction();
  const [note, setNote] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await run(() => api(`/staff/leaves/${leave.id}/reject`, { method: "POST", body: { decisionNote: note.trim() } }));
    if (r !== undefined) onDone();
  }
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <p className="text-sm text-slate-700">{leave.memberName} · {dayLabel(leave.startDate)} → {dayLabel(leave.endDate)}</p>
      {error && <Alert tone="error">{error}</Alert>}
      <Field id="rj-note" label="Raison du refus" error={fields.decisionNote} hint="L'employé la verra." required>
        <input {...fieldA11y("rj-note", fields.decisionNote, "x")} maxLength={300} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>Retour</Button>
        <Button type="submit" variant="danger" loading={busy}>Refuser la demande</Button>
      </div>
    </form>
  );
}

/** Aide a la decision (patron) : ce qui changerait si la demande etait validee. Calcule a la demande, ne modifie rien. */
function ImpactBox({ leaveId }: { leaveId: string }) {
  const [impact, setImpact] = useState<LeaveImpactResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setBusy(true);
    setError(null);
    try {
      setImpact(await api<LeaveImpactResponse>(`/staff/leaves/${leaveId}/impact`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Analyse impossible pour le moment.");
    } finally {
      setBusy(false);
    }
  }

  if (!impact) {
    return (
      <div>
        <Button variant="ghost" loading={busy} onClick={load}>Voir l&apos;impact sur le planning</Button>
        {error && <div className="mt-2"><Alert tone="error">{error}</Alert></div>}
      </div>
    );
  }
  const tone = impact.level === "OK" ? "success" : impact.level === "ATTENTION" ? "warning" : "danger";
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={tone}>{IMPACT_LABELS[impact.level]}</Badge>
        <Badge tone={impact.summary.mode === "ia" ? "info" : "neutral"}>{impact.summary.mode === "ia" ? "Synthèse IA" : "Calcul automatique"}</Badge>
      </div>
      <p className="text-slate-800">{impact.summary.text}</p>
      {impact.shifts.length > 0 && (
        <ul className="space-y-1">
          {impact.shifts.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2">
              <span>{dayLabel(s.date)} · {s.startTime}–{s.endTime} · {POSITION_LABELS[s.position]}{s.slot ? ` · ${SLOT_LABELS[s.slot]}` : ""}</span>
              {s.uncovered ? <Badge tone="danger">Personne d&apos;autre sur ce poste</Badge> : <Badge tone="success">{s.coveredBy} collègue(s) présent(s)</Badge>}
            </li>
          ))}
        </ul>
      )}
      {impact.sameRoleOff.length > 0 && (
        <p className="text-slate-700">Déjà en congé (même poste) : {impact.sameRoleOff.map((o) => `${o.name} (${dayLabel(o.startDate)} → ${dayLabel(o.endDate)})`).join(", ")}</p>
      )}
      {impact.pendingOverlaps.length > 0 && (
        <p className="text-slate-700">Autres demandes en attente sur ces dates : {impact.pendingOverlaps.map((o) => `${o.name} (${dayLabel(o.startDate)} → ${dayLabel(o.endDate)})`).join(", ")}</p>
      )}
      <p className="text-xs text-slate-500">Aide à la décision : rien n&apos;est modifié. La décision reste la vôtre.</p>
    </div>
  );
}

/** Solde de congés payés : le mien (employé) ou celui de toute l'équipe (patron). */
function Balances({ balances, team }: { balances: LeaveBalanceView[]; team: boolean }) {
  if (balances.length === 0) return null;
  if (!team) {
    const b = balances[0];
    return (
      <Card>
        <CardTitle>Congés payés {b.year}</CardTitle>
        <p className="mt-2 text-sm text-slate-700">
          <strong className="text-2xl text-slate-900">{b.remaining}</strong> jour(s) restant(s) sur {b.allowance}
          <span className="block text-slate-600">{b.used} pris · {b.pending} en attente de décision</span>
        </p>
      </Card>
    );
  }
  return (
    <Card>
      <CardTitle>Soldes de congés payés {balances[0].year}</CardTitle>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-500 uppercase">
            <tr><th className="py-2 pr-4">Employé</th><th className="py-2 pr-4">Acquis</th><th className="py-2 pr-4">Pris</th><th className="py-2 pr-4">En attente</th><th className="py-2">Restant</th></tr>
          </thead>
          <tbody>
            {balances.map((b) => (
              <tr key={b.membershipId} className="border-t border-slate-100">
                <td className="py-2 pr-4">{b.memberName}</td>
                <td className="py-2 pr-4">{b.allowance} j</td>
                <td className="py-2 pr-4">{b.used} j</td>
                <td className="py-2 pr-4">{b.pending} j</td>
                <td className="py-2"><Badge tone={b.remaining === 0 ? "danger" : b.remaining <= 3 ? "warning" : "success"}>{b.remaining} j</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
