"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Alert, EmptyState } from "@/components/ui/States";
import { api } from "@/lib/api-client";
import {
  addDays, dayLabel, formatMinutes, LEAVE_TYPE_LABELS, POSITION_LABELS, POSITION_STYLE, SLOT_LABELS, weekDates, weekLabel,
  type LeaveMarker, type ShiftView, type TeamMemberView,
} from "@/lib/staff";
import { AssistantPanel } from "./AssistantPanel";
import { Modal } from "./Modal";
import { ShiftForm } from "./ShiftForm";
import { useAction } from "./useAction";

interface Row { membershipId: string; name: string }

/**
 * Grille de la semaine : une ligne par employe, une colonne par jour. Le patron planifie et annule ;
 * les autres voient uniquement leur propre ligne (le serveur applique la meme regle).
 */
export function PlanningBoard({
  week, today, members, shifts, leaves, canManage,
}: {
  week: string;
  today: string;
  members: TeamMemberView[];
  shifts: ShiftView[];
  leaves: LeaveMarker[];
  canManage: boolean;
}) {
  const dates = weekDates(week);
  const [adding, setAdding] = useState<{ membershipId?: string; date: string } | null>(null);
  const [cancelling, setCancelling] = useState<ShiftView | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const cancel = useAction();

  const activeMembers = members.filter((m) => m.status === "ACTIVE");
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (const m of members) {
    if (m.status !== "ACTIVE" && !shifts.some((s) => s.membershipId === m.membershipId)) continue;
    rows.push({ membershipId: m.membershipId, name: `${m.firstName} ${m.lastName}` });
    seen.add(m.membershipId);
  }
  for (const s of shifts) {
    if (!seen.has(s.membershipId)) {
      rows.push({ membershipId: s.membershipId, name: s.memberName });
      seen.add(s.membershipId);
    }
  }

  const hours = new Map<string, number>();
  for (const s of shifts) hours.set(s.membershipId, (hours.get(s.membershipId) ?? 0) + s.minutes);
  const weeklyOf = new Map(members.map((m) => [m.membershipId, m.weeklyHours]));

  async function confirmCancel() {
    if (!cancelling) return;
    const done = await cancel.run(() => api(`/staff/shifts/${cancelling.id}`, { method: "DELETE" }));
    if (done !== undefined) setCancelling(null);
  }

  return (
    <>
      {canManage && <AssistantPanel weekStart={week} />}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={`/personnel/planning?semaine=${addDays(week, -7)}`} className={buttonClass("secondary")} aria-label="Semaine précédente">←</Link>
          <p className="min-w-0 text-sm font-semibold text-slate-900 sm:min-w-64 sm:text-center">{weekLabel(week)}</p>
          <Link href={`/personnel/planning?semaine=${addDays(week, 7)}`} className={buttonClass("secondary")} aria-label="Semaine suivante">→</Link>
        </div>
        <div className="flex gap-2">
          <Link href="/personnel/planning" className={buttonClass("ghost")}>Cette semaine</Link>
          {canManage && activeMembers.length > 0 && (
            <Button onClick={() => setAdding({ date: dates.includes(today) ? today : week })}>+ Planifier un service</Button>
          )}
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="mb-4 space-y-2">
          {warnings.map((w) => <Alert key={w} tone="warning">{w}</Alert>)}
        </div>
      )}
      {cancel.error && !cancelling && <div className="mb-4"><Alert tone="error">{cancel.error}</Alert></div>}

      {rows.length === 0 ? (
        <EmptyState title="Aucun service cette semaine" description={canManage ? "Planifiez un service ou laissez l'assistant proposer la semaine." : "Votre responsable n'a pas encore publié de planning pour cette semaine."} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="w-44 px-3 py-3 font-semibold">Employé</th>
                {dates.map((d) => (
                  <th key={d} className={`px-2 py-3 font-semibold ${d === today ? "bg-brand-50 text-brand-800" : ""}`}>{dayLabel(d)}</th>
                ))}
                <th className="w-24 px-3 py-3 font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const total = hours.get(r.membershipId) ?? 0;
                const contract = weeklyOf.get(r.membershipId);
                const over = contract !== undefined && total > contract * 60;
                return (
                  <tr key={r.membershipId} className="border-t border-slate-100 align-top">
                    <th scope="row" className="px-3 py-2 font-medium text-slate-900">{r.name}</th>
                    {dates.map((d) => {
                      const cellShifts = shifts.filter((s) => s.membershipId === r.membershipId && s.date === d);
                      const leave = leaves.find((l) => l.membershipId === r.membershipId && l.startDate <= d && d <= l.endDate);
                      return (
                        <td key={d} className={`px-1.5 py-2 ${d === today ? "bg-brand-50/40" : ""}`}>
                          <div className="space-y-1">
                            {leave && <Badge tone="info">{LEAVE_TYPE_LABELS[leave.type]}</Badge>}
                            {cellShifts.map((s) => (
                              <div key={s.id} className={`rounded-md px-1.5 py-1 text-xs ring-1 ring-inset ${POSITION_STYLE[s.position]}`}>
                                <div className="flex items-start justify-between gap-1">
                                  <span className="font-semibold">{s.startTime}–{s.endTime}</span>
                                  {canManage && (
                                    <button type="button" aria-label={`Annuler le service de ${s.memberName} le ${dayLabel(s.date)}`} className="-m-1 min-h-6 min-w-6 rounded p-1 text-slate-600 hover:bg-white/70" onClick={() => { cancel.setError(null); setCancelling(s); }}>✕</button>
                                  )}
                                </div>
                                <div>{POSITION_LABELS[s.position]}{s.slot ? ` · ${SLOT_LABELS[s.slot]}` : ""}</div>
                                {s.onLeave && <div className="mt-0.5 font-semibold text-red-800">⚠ En congé : à réaffecter</div>}
                              </div>
                            ))}
                            {canManage && !leave && (
                              <button type="button" aria-label={`Planifier ${r.name} le ${dayLabel(d)}`} className="min-h-6 w-full rounded border border-dashed border-slate-300 text-xs text-slate-500 hover:border-brand-500 hover:text-brand-700" onClick={() => setAdding({ membershipId: r.membershipId, date: d })}>+</button>
                            )}
                          </div>
                        </td>
                      );
                    })}
                    <td className="px-3 py-2">
                      <span className={over ? "font-semibold text-red-700" : "text-slate-800"}>{formatMinutes(total)}</span>
                      {contract !== undefined && <span className="block text-xs text-slate-500">/ {contract} h{over ? " ⚠" : ""}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Le poste est indiqué en texte et en couleur. Un service ne peut pas chevaucher un autre ni tomber pendant un congé validé.</p>

      <Modal open={adding !== null} title="Planifier un service" onClose={() => setAdding(null)}>
        {adding && (
          <ShiftForm
            members={activeMembers}
            initialMember={adding.membershipId}
            initialDate={adding.date}
            onCancel={() => setAdding(null)}
            onDone={(w) => { setWarnings(w); setAdding(null); }}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={cancelling !== null}
        title="Annuler ce service ?"
        confirmLabel="Annuler le service"
        danger
        loading={cancel.busy}
        onConfirm={confirmCancel}
        onCancel={() => setCancelling(null)}
      >
        {cancelling && (
          <>
            <p>{cancelling.memberName} · {dayLabel(cancelling.date, "long")} · {cancelling.startTime}–{cancelling.endTime}</p>
            {cancel.error && <div className="mt-3"><Alert tone="error">{cancel.error}</Alert></div>}
          </>
        )}
      </ConfirmDialog>
    </>
  );
}
