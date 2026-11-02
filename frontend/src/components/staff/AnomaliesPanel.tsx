"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Alert } from "@/components/ui/States";
import { api, ApiError } from "@/lib/api-client";
import { ANOMALY_LABELS, dayLabel, type AnomaliesResponse } from "@/lib/staff";

/** Analyse des pointages (patron) : anomalies detectees par regles, avec une synthese redigee par l'IA si elle est disponible. */
export function AnomaliesPanel({ from, to }: { from: string; to: string }) {
  const [result, setResult] = useState<AnomaliesResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function analyse() {
    setBusy(true);
    setError(null);
    try {
      setResult(await api<AnomaliesResponse>(`/staff/anomalies?from=${from}&to=${to}`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Analyse impossible pour le moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle action={<Button variant="secondary" loading={busy} onClick={analyse}>{result ? "Relancer l'analyse" : "Analyser les 7 derniers jours"}</Button>}>
        Anomalies de pointage
      </CardTitle>
      <p className="mb-3 text-sm text-slate-600">
        Retards, départs anticipés, absences non justifiées et oublis de pointage, repérés en comparant le planning et les pointages réels.
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      {result && (
        <div className="space-y-3">
          <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-800">
            <div className="mb-1">
              <Badge tone={result.summary.mode === "ia" ? "info" : "neutral"}>
                {result.summary.mode === "ia" ? "Synthèse rédigée par l'IA" : "Synthèse automatique (règles)"}
              </Badge>
            </div>
            {result.summary.text}
          </div>
          {result.items.length === 0 ? (
            <p className="text-sm text-slate-600">Aucune anomalie sur la période.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {result.items.map((a, i) => (
                <li key={`${a.membershipId}-${a.date}-${a.type}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span><strong>{a.memberName}</strong> · {dayLabel(a.date)}</span>
                  <span className="flex items-center gap-2">
                    <Badge tone={a.type === "NO_SHOW" || a.type === "MISSING_CLOCK_OUT" ? "danger" : "warning"}>{ANOMALY_LABELS[a.type]}</Badge>
                    {a.minutes !== null && <span className="text-slate-600">{a.minutes} min</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-slate-500">Les anomalies sont des signaux à vérifier : seule la personne responsable décide d&apos;une suite.</p>
        </div>
      )}
    </Card>
  );
}
