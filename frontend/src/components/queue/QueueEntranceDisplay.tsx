"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api } from "@/lib/api-client";

type Display = { restaurantName: string; suspended: boolean; waitingGroups: number; peopleWaiting: number; calledNumbers: number[]; freeTables: { label: string; capacity: number }[]; estimatedWaitMinutes: number | null; estimateDisclaimer: string };

export function QueueEntranceDisplay({ slug }: { slug: string }) {
  const [data, setData] = useState<Display | null>(null);
  const [href, setHref] = useState("");
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try { setData(await api<Display>(`/public/queue/${encodeURIComponent(slug)}/display`)); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Affichage indisponible."); }
  }, [slug]);
  useEffect(() => { setHref(`${window.location.origin}/attente/${encodeURIComponent(slug)}`); void refresh(); const timer = window.setInterval(() => void refresh(), 8000); return () => window.clearInterval(timer); }, [refresh, slug]);

  return <main className="min-h-dvh bg-slate-950 px-4 py-8 text-white sm:px-8">
    <div className="mx-auto grid min-h-[80dvh] max-w-6xl items-center gap-8 lg:grid-cols-[1fr_320px]">
      <section className="text-center lg:text-left">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-300">{data?.restaurantName ?? "RestoStock"}</p>
        <h1 className="mt-3 text-3xl font-bold sm:text-5xl">File d’attente</h1>
        {data?.suspended && <p className="mt-4 inline-block rounded-lg bg-amber-300/15 px-4 py-2 font-semibold text-amber-200">Les inscriptions sont fermées pour le moment.</p>}
        <div className="mt-8 grid gap-4 sm:grid-cols-3"><div className="rounded-2xl bg-white/10 p-5"><p className="text-sm text-slate-300">Groupes en attente</p><p className="mt-1 text-4xl font-bold">{data?.waitingGroups ?? "—"}</p></div><div className="rounded-2xl bg-white/10 p-5"><p className="text-sm text-slate-300">Personnes en attente</p><p className="mt-1 text-4xl font-bold">{data?.peopleWaiting ?? "—"}</p></div><div className="rounded-2xl bg-white/10 p-5"><p className="text-sm text-slate-300">Attente estimée</p><p className="mt-1 text-4xl font-bold">{data?.estimatedWaitMinutes === null || data?.estimatedWaitMinutes === undefined ? "—" : `${data.estimatedWaitMinutes} min`}</p></div></div>
        <section className="mt-7 rounded-2xl bg-white/10 p-5"><h2 className="font-semibold">Numéros appelés récemment</h2><div className="mt-3 flex flex-wrap gap-3">{data?.calledNumbers.map((number) => <span key={number} className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-400 text-xl font-black text-slate-950">{number}</span>)}{!data?.calledNumbers.length && <p className="text-sm text-slate-300">Aucun appel récent.</p>}</div></section>
        <section className="mt-4 rounded-2xl bg-white/10 p-5"><h2 className="font-semibold">Tables libres</h2><div className="mt-3 flex flex-wrap gap-2">{data?.freeTables.map((table) => <span key={table.label} className="rounded-lg bg-emerald-400/15 px-3 py-2 text-sm text-emerald-100">{table.label} · {table.capacity} places</span>)}{!data?.freeTables.length && <p className="text-sm text-slate-300">Aucune table libre actuellement.</p>}</div></section>
        <p className="mt-4 text-sm text-slate-400">{error || data?.estimateDisclaimer || "L’attente indiquée est une estimation."}</p>
      </section>
      <aside className="mx-auto w-full max-w-xs rounded-2xl bg-white p-5 text-center text-slate-900"><h2 className="text-lg font-bold">Rejoignez la file</h2><p className="mt-1 text-sm text-slate-600">Scannez ce QR code avec votre téléphone.</p>{href && <div className="mt-4 flex justify-center rounded-xl border border-slate-200 p-3"><QRCodeSVG value={href} size={220} level="M" marginSize={2} title="QR code pour rejoindre la file" /></div>}<p className="mt-3 break-all text-xs text-slate-500">{href}</p></aside>
    </div>
  </main>;
}