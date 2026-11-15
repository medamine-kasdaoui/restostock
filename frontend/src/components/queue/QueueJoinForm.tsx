"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api-client";
import { Alert } from "@/components/ui/States";

type PublicDisplay = { restaurantName: string; suspended: boolean; waitingGroups: number; estimatedWaitMinutes: number | null };
type JoinResult = { trackingPath: string; dailyNumber: number; estimatedWaitMinutes: number | null };

export function QueueJoinForm({ slug, initialName, initialPhone, connectedClient }: { slug: string; initialName: string; initialPhone: string; connectedClient: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [partySize, setPartySize] = useState("2");
  const [display, setDisplay] = useState<PublicDisplay | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => { void api<PublicDisplay>(`/public/queue/${encodeURIComponent(slug)}/display`).then(setDisplay).catch(() => undefined); }, [slug]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setLoading(true);
    try {
      const result = await api<JoinResult>(`/public/queue/${encodeURIComponent(slug)}`, { method: "POST", body: { name: name.trim(), partySize: Number(partySize), ...(phone.trim() ? { phone: phone.trim() } : {}) } });
      router.push(result.trackingPath);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Inscription impossible.");
    } finally { setLoading(false); }
  }

  return <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
    <p className="text-sm font-semibold uppercase tracking-wide text-brand-700">{display?.restaurantName ?? slug}</p>
    <h1 className="mt-2 text-2xl font-bold text-slate-900">Rejoindre la file</h1>
    <p className="mt-2 text-sm text-slate-600">Inscrivez votre groupe pour recevoir un numéro et suivre votre attente sur cette page.</p>
    {display?.suspended && <div className="mt-5"><Alert tone="warning">Les inscriptions sont fermées pour le moment. Veuillez réessayer plus tard.</Alert></div>}
    {error && <div className="mt-5"><Alert tone="error">{error}</Alert></div>}
    <form onSubmit={submit} className="mt-5 space-y-4">
      <label className="grid gap-1.5 text-sm font-medium text-slate-800">Nom du groupe<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="rounded-lg border border-slate-300 px-3 py-2.5" placeholder="Votre nom" /></label>
      <label className="grid gap-1.5 text-sm font-medium text-slate-800">Nombre de personnes<select required value={partySize} onChange={(e) => setPartySize(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2.5">{Array.from({ length: 20 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} {n === 1 ? "personne" : "personnes"}</option>)}</select></label>
      <label className="grid gap-1.5 text-sm font-medium text-slate-800">Téléphone <span className="font-normal text-slate-500">(facultatif)</span><input type="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" className="rounded-lg border border-slate-300 px-3 py-2.5" placeholder="+216 …" /></label>
      {connectedClient && <p className="text-xs text-slate-500">Nom et téléphone préremplis depuis votre compte client. Vous pouvez les modifier pour ce passage.</p>}
      <p className="text-xs leading-5 text-slate-500">L’attente affichée est une estimation. Gardez cette page ouverte : elle vous indiquera quand votre table est prête.</p>
      <button disabled={loading || display?.suspended} className="w-full rounded-lg bg-brand-700 px-4 py-3 font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50">{loading ? "Inscription…" : "Prendre un numéro"}</button>
    </form>
  </section>;
}