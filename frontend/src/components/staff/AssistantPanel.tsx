"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Alert } from "@/components/ui/States";
import { inputClass } from "@/components/ui/Field";
import { api } from "@/lib/api-client";
import {
  dayLabel, formatMinutes, POSITION_LABELS, SLOT_LABELS,
  type BulkResponse, type ServiceSlot, type StaffPosition, type SuggestionResponse,
} from "@/lib/staff";
import { useAction } from "./useAction";

interface Need { position: StaffPosition; slot: ServiceSlot; count: number }

/**
 * Assistant de planning : le patron indique les besoins (poste, service, nombre de personnes),
 * le serveur propose une semaine equilibree. RIEN n'est enregistre tant que le patron ne clique pas sur "Appliquer".
 */
export function AssistantPanel({ weekStart }: { weekStart: string }) {
  const [open, setOpen] = useState(false);
  const [needs, setNeeds] = useState<Need[]>([
    { position: "CUISINE", slot: "MIDI", count: 1 },
    { position: "CUISINE", slot: "SOIR", count: 1 },
    { position: "SALLE", slot: "SOIR", count: 1 },
  ]);
  const [suggestion, setSuggestion] = useState<SuggestionResponse | null>(null);
  const [applied, setApplied] = useState<BulkResponse | null>(null);
  const propose = useAction();
  const apply = useAction();

  function update(i: number, patch: Partial<Need>) {
    setNeeds((all) => all.map((n, j) => (j === i ? { ...n, ...patch } : n)));
    setSuggestion(null);
    setApplied(null);
  }

  async function suggest() {
    setApplied(null);
    const result = await propose.run(() => api<SuggestionResponse>("/staff/assistant/suggest", { method: "POST", body: { weekStart, needs } }));
    if (result) setSuggestion(result);
  }

  async function applyAll() {
    if (!suggestion) return;
    const shifts = suggestion.proposals.map((p) => ({
      membershipId: p.membershipId, date: p.date, startTime: p.startTime, endTime: p.endTime, position: p.position, slot: p.slot,
    }));
    const result = await apply.run(() => api<BulkResponse>("/staff/shifts/bulk", { method: "POST", body: { shifts } }));
    if (result) {
      setApplied(result);
      setSuggestion(null);
    }
  }

  if (!open) {
    return (
      <div className="mb-4">
        <Button variant="secondary" onClick={() => setOpen(true)}>Proposer un planning (assistant)</Button>
      </div>
    );
  }

  const byDay = new Map<string, SuggestionResponse["proposals"]>();
  for (const p of suggestion?.proposals ?? []) byDay.set(p.date, [...(byDay.get(p.date) ?? []), p]);

  return (
    <Card className="mb-6">
      <CardTitle action={<Button variant="ghost" onClick={() => setOpen(false)}>Fermer</Button>}>Assistant de planning</CardTitle>
      <p className="mb-4 text-sm text-slate-600">
        Indiquez ce dont vous avez besoin chaque jour de la semaine. L&apos;assistant répartit les services en équilibrant les heures, en respectant les
        congés validés, les chevauchements et le volume de chaque contrat. <strong>Rien n&apos;est enregistré avant votre validation.</strong>
      </p>

      <div className="space-y-2">
        {needs.map((n, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_5rem_auto] items-center gap-2">
            <select aria-label="Poste" className={inputClass} value={n.position} onChange={(e) => update(i, { position: e.target.value as StaffPosition })}>
              {Object.entries(POSITION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select aria-label="Service" className={inputClass} value={n.slot} onChange={(e) => update(i, { slot: e.target.value as ServiceSlot })}>
              {Object.entries(SLOT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input aria-label="Nombre de personnes" type="number" min={1} max={20} className={inputClass} value={n.count} onChange={(e) => update(i, { count: Math.max(1, Number(e.target.value) || 1) })} />
            <Button variant="ghost" aria-label="Retirer ce besoin" disabled={needs.length === 1} onClick={() => { setNeeds((all) => all.filter((_, j) => j !== i)); setSuggestion(null); }}>✕</Button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" disabled={needs.length >= 20} onClick={() => { setNeeds((all) => [...all, { position: "SALLE", slot: "MIDI", count: 1 }]); setSuggestion(null); }}>+ Ajouter un besoin</Button>
        <Button loading={propose.busy} onClick={suggest}>Proposer</Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">Chaque besoin s&apos;applique aux 7 jours de la semaine ; retirez ensuite les services en trop dans la grille.</p>

      {propose.error && <div className="mt-4"><Alert tone="error">{propose.error}</Alert></div>}
      {apply.error && <div className="mt-4"><Alert tone="error">{apply.error}</Alert></div>}

      {applied && (
        <div className="mt-4 space-y-2">
          <Alert tone="success">{applied.created.length} service(s) enregistré(s).</Alert>
          {applied.skipped.length > 0 && <Alert tone="warning">{applied.skipped.length} service(s) ignoré(s) : {[...new Set(applied.skipped.map((s) => s.reason))].join(" ; ")}</Alert>}
          {applied.warnings.map((w) => <Alert key={w} tone="warning">{w}</Alert>)}
        </div>
      )}

      {suggestion && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">Proposition calculée par règles</Badge>
            <span className="text-sm text-slate-600">{suggestion.proposals.length} service(s) proposé(s)</span>
          </div>
          {suggestion.unfilled.length > 0 && (
            <Alert tone="warning">
              Besoins non couverts (personne de disponible) :{" "}
              {suggestion.unfilled.map((u) => `${dayLabel(u.date)} ${SLOT_LABELS[u.slot]} ${POSITION_LABELS[u.position as StaffPosition] ?? u.position} (${u.missing})`).join(", ")}
            </Alert>
          )}
          {suggestion.proposals.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {[...byDay.entries()].map(([date, list]) => (
                <li key={date} className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:gap-4">
                  <strong className="sm:w-28">{dayLabel(date)}</strong>
                  <span className="text-slate-700">
                    {list.map((p) => `${p.memberName} (${SLOT_LABELS[p.slot]}, ${POSITION_LABELS[p.position]})`).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {suggestion.perMember.length > 0 && (
            <p className="text-sm text-slate-600">
              Charge de la semaine :{" "}
              {suggestion.perMember.map((m) => `${m.name} ${formatMinutes(m.totalMinutes)} / ${formatMinutes(m.contractMinutes)}`).join(" · ")}
            </p>
          )}
          {suggestion.proposals.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button loading={apply.busy} onClick={applyAll}>Appliquer cette proposition</Button>
              <Button variant="secondary" onClick={() => setSuggestion(null)} disabled={apply.busy}>Ignorer</Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
