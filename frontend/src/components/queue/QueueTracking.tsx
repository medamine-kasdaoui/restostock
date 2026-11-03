"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { Alert } from "@/components/ui/States";

type Tracking = { id: string; dailyNumber: number; name: string; partySize: number; phone: string | null; status: "waiting" | "called" | "seated" | "absent" | "removed"; position: number | null; groupsAhead: number | null; estimatedWaitMinutes: number | null; estimated: boolean; tableLabel: string | null; callExpiresAt: string | null; accountLinked: boolean; statusReason: string | null };
const statusText: Record<Tracking["status"], string> = { waiting: "Votre groupe est en attente", called: "Votre table est prête", seated: "Vous êtes installé à table", absent: "Le délai d’appel est dépassé", removed: "Vous avez quitté la file" };

export function QueueTracking({ token }: { token: string }) {
  const [entry, setEntry] = useState<Tracking | null>(null);
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState(false);

  const refresh = useCallback(async () => {
    try { setEntry(await api<Tracking>(`/public/queue/track/${encodeURIComponent(token)}`)); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Lien de suivi indisponible."); }
  }, [token]);

  useEffect(() => { void refresh(); const timer = window.setInterval(() => void refresh(), 8000); return () => window.clearInterval(timer); }, [refresh]);

  async function leave() {
    if (!window.confirm("Voulez-vous quitter la file d’attente ?")) return;
    setLeaving(true); setError("");
    try { setEntry(await api<Tracking>(`/public/queue/track/${encodeURIComponent(token)}`, { method: "DELETE" })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Impossible de quitter la file."); }
    finally { setLeaving(false); }
  }

  return <section className="mx-auto max-w-xl space-y-4">
    {error && <Alert tone="error">{error}</Alert>}
    {entry ? <article className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-wide text-brand-700">Suivi de la file</p>
      <div className="mx-auto mt-4 flex h-24 w-24 items-center justify-center rounded-full bg-brand-700 text-4xl font-black text-white">{entry.dailyNumber}</div>
      <h1 className="mt-4 text-2xl font-bold text-slate-900">Numéro {entry.dailyNumber}</h1>
      <p className={`mt-2 font-semibold ${entry.status === "called" ? "text-emerald-700" : "text-slate-800"}`}>{statusText[entry.status]}</p>
      <p className="mt-2 text-sm text-slate-600">{entry.name} · {entry.partySize} {entry.partySize > 1 ? "personnes" : "personne"}{entry.phone ? ` · ${entry.phone}` : ""}</p>
      {entry.status === "waiting" && <div className="mt-6 grid grid-cols-2 gap-3 text-left"><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-600">Votre position</p><p className="text-xl font-bold">{entry.position ?? "—"}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-600">Groupes devant vous</p><p className="text-xl font-bold">{entry.groupsAhead ?? "—"}</p></div><div className="col-span-2 rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-600">Attente estimée</p><p className="text-xl font-bold">{entry.estimatedWaitMinutes === null ? "Indisponible" : `${entry.estimatedWaitMinutes} min`}</p></div></div>}
      {entry.status === "called" && <div className="mt-5 rounded-xl bg-emerald-50 p-4 text-left text-sm text-emerald-900"><p className="font-semibold">Présentez-vous au personnel dans les 5 minutes.</p>{entry.callExpiresAt && <p className="mt-1">Fin du délai : {new Date(entry.callExpiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{entry.tableLabel ? ` · ${entry.tableLabel}` : ""}</p>}</div>}
      {entry.statusReason && <p className="mt-4 text-sm text-slate-600">{entry.statusReason}</p>}
      <p className="mt-5 text-xs leading-5 text-slate-500">L’attente est une estimation et peut varier pendant le service. Cette page s’actualise automatiquement.</p>
      {(entry.status === "waiting" || entry.status === "called") && <button onClick={() => void leave()} disabled={leaving} className="mt-5 rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-800 disabled:opacity-50">{leaving ? "Retrait…" : "Quitter la file"}</button>}
      {entry.accountLinked && <p className="mt-4 text-xs text-slate-500">Ce passage est enregistré dans l’historique de votre compte client.</p>}
    </article> : !error && <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">Chargement du suivi…</div>}
  </section>;
}