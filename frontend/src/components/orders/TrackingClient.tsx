"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api-client";

type TrackedOrder = { dailyNumber: number; status: string; statusLabel: string; channel: string; total: number; paidAmount: number; remainingAmount: number; paymentStatus: string; currency: string; estimatedPreparationMinutes: number; pickupClaimedAt: string | null; lines: { dishName: string; quantity: number }[]; events: { toStatus: string; createdAt: string }[] };
const money = (amount: number) => new Intl.NumberFormat("fr-TN", { style: "currency", currency: "TND", minimumFractionDigits: 3 }).format(amount);

export function TrackingClient({ token }: { token: string }) {
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [pickupCode, setPickupCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const refresh = () => api<{ order: TrackedOrder; pickupCode: string | null }>(`/public/orders/${encodeURIComponent(token)}`).then(result => {
      if (active) { setOrder(result.order); setPickupCode(result.pickupCode); setError(""); }
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Suivi indisponible."); });
    void refresh(); const timer = window.setInterval(refresh, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [token]);
  if (error && !order) return <main className="mx-auto max-w-xl px-5 py-12"><h1 className="text-2xl font-bold">Suivi indisponible</h1><p className="mt-2 text-slate-600">{error}</p><Link className="mt-5 inline-block text-brand-700 underline" href="/">Retour à l’accueil</Link></main>;
  if (!order) return <main className="mx-auto max-w-xl px-5 py-12 text-slate-600">Chargement du suivi…</main>;
  const final = ["COMPLETED", "REJECTED", "EXPIRED", "CANCELLED_BEFORE_PREPARATION", "CANCELLED_AFTER_PREPARATION"].includes(order.status);
  return <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
    <Link href="/" className="text-sm text-brand-700 underline">RestoStock</Link>
    <section className="mt-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Suivi de commande</p>
      <h1 className="mt-2 text-3xl font-bold">Commande n° {order.dailyNumber}</h1>
      <p className="mt-4 inline-flex rounded-full bg-brand-50 px-4 py-2 font-semibold text-brand-800">{order.statusLabel}</p>
      {!final && <p className="mt-3 text-sm text-slate-600">Délai standard estimé : environ {order.estimatedPreparationMinutes} minutes.</p>}
      {pickupCode && <div className="mt-6 rounded-2xl border-2 border-dashed border-brand-400 bg-brand-50 p-4 text-center"><p className="text-sm font-semibold text-brand-900">Code de retrait à présenter au comptoir</p><code className="mt-2 block break-all text-lg font-bold tracking-wider text-brand-800">{pickupCode}</code><p className="mt-2 text-xs text-slate-600">Ce code ne peut être utilisé qu’une seule fois.</p></div>}
      {order.channel === "PICKUP" && order.pickupClaimedAt && <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Retrait confirmé. Merci et bon appétit !</p>}
      <h2 className="mt-7 font-semibold">Votre panier</h2>
      <ul className="mt-2 divide-y divide-slate-100">{order.lines.map((line, index) => <li key={`${line.dishName}-${index}`} className="flex justify-between py-2 text-sm"><span>{line.quantity} × {line.dishName}</span></li>)}</ul>
      <div className="mt-3 flex justify-between border-t border-slate-100 pt-3 font-bold"><span>Total</span><span>{money(order.total)}</span></div>
      <section className="mt-6 rounded-xl border border-brand-200 bg-brand-50 p-4"><h2 className="font-semibold">Votre paiement</h2><dl className="mt-3 space-y-2 text-sm"><div className="flex justify-between"><dt>Déjà réglé</dt><dd>{money(order.paidAmount ?? 0)}</dd></div><div className="flex justify-between"><dt>Restant à payer</dt><dd>{money(order.remainingAmount ?? order.total)}</dd></div></dl><p className="mt-3 text-sm font-semibold">{order.paymentStatus === "PAID" ? "Paiement reçu — merci !" : order.paymentStatus === "PARTIAL" ? "Paiement partiel enregistré" : "Paiement en espèces auprès du restaurant"}</p></section>
      <h2 className="mt-7 font-semibold">Étapes</h2>
      <ol className="mt-3 space-y-3">{order.events.map((event, index) => <li key={`${event.toStatus}-${index}`} className="flex items-start gap-3 text-sm"><span className="mt-1 h-2.5 w-2.5 rounded-full bg-brand-600" /><span>{labelFor(event.toStatus)} <span className="text-slate-500">· {new Date(event.createdAt).toLocaleTimeString("fr-TN", { hour: "2-digit", minute: "2-digit" })}</span></span></li>)}</ol>
      <p className="mt-6 text-xs text-slate-500">Le suivi s’actualise automatiquement. Le paiement se fait en espèces au retrait ou à la livraison.</p>
    </section>
  </main>;
}
function labelFor(status: string) {
  return ({ PENDING: "Commande reçue", ACCEPTED: "Commande acceptée", REJECTED: "Commande refusée", EXPIRED: "Commande expirée", IN_PREPARATION: "Préparation commencée", READY: "Commande prête", OUT_FOR_DELIVERY: "Commande en livraison", COMPLETED: "Commande terminée", CANCELLED_BEFORE_PREPARATION: "Annulée avant préparation", CANCELLED_AFTER_PREPARATION: "Annulée après préparation" } as Record<string, string>)[status] ?? status;
}
