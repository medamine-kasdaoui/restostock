"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api-client";
import { QRCodeSVG } from "qrcode.react";
import { formatTnd as money } from "@/lib/currency.mjs";
import { closureTrackingReason, formatOrderReference, rejectionTrackingMessage } from "./order-board-policy.mjs";

type TrackedOrder = { dailyNumber: number; businessDate: string; status: string; statusLabel: string; channel: string; total: number; currency: string; estimatedPreparationMinutes: number; pickupClaimedAt: string | null; pickupCodeExpiresAt: string | null; cancelReason: string | null; closureReason?: string | null; lines: { dishName: string; quantity: number }[]; events: { toStatus: string; createdAt: string; reason?: string | null }[] };

export function TrackingClient({ token }: { token: string }) {
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [pickupCode, setPickupCode] = useState<string | null>(null);
  const [pickupQrToken, setPickupQrToken] = useState<string | null>(null);
  const [pickupCodeExpiresAt, setPickupCodeExpiresAt] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const refresh = () => api<{ order: TrackedOrder; pickupCode: string | null; pickupQrToken: string | null; pickupCodeExpiresAt: string | null }>(`/public/orders/${encodeURIComponent(token)}`).then(result => {
      if (active) { setOrder(result.order); setPickupCode(result.pickupCode); setPickupQrToken(result.pickupQrToken); setPickupCodeExpiresAt(result.pickupCodeExpiresAt); setError(""); }
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Suivi indisponible."); });
    void refresh(); const timer = window.setInterval(refresh, 12000);
    return () => { active = false; window.clearInterval(timer); };
  }, [token]);
  if (error && !order) return <main className="mx-auto max-w-xl px-5 py-12"><h1 className="text-2xl font-bold">Suivi indisponible</h1><p className="mt-2 text-slate-600">{error}</p><Link className="mt-5 inline-block text-brand-700 underline" href="/">Retour à l’accueil</Link></main>;
  if (!order) return <main className="mx-auto max-w-xl px-5 py-12 text-slate-600">Chargement du suivi…</main>;
  const final = ["COMPLETED", "REJECTED", "EXPIRED", "CANCELLED_BEFORE_PREPARATION", "CANCELLED_AFTER_PREPARATION", "CLOSED_STALE"].includes(order.status);
  const rejectionMessage = rejectionTrackingMessage(order.status, order.cancelReason);
  const closureReason = closureTrackingReason(order.closureReason, order.events);
  const pickupEligible = order.channel !== "DELIVERY";
  return <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
    <Link href="/" className="text-sm text-brand-700 underline">RestoStock</Link>
    <section className="mt-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Suivi de commande</p>
      <h1 className="mt-2 text-3xl font-bold">Commande {formatOrderReference(order.dailyNumber, order.businessDate)}</h1>
      <p className="mt-4 inline-flex rounded-full bg-brand-50 px-4 py-2 font-semibold text-brand-800">{order.statusLabel}</p>
      {!final && <p className="mt-3 text-sm text-slate-600">Délai standard estimé : environ {order.estimatedPreparationMinutes} minutes.</p>}
      {(pickupCode || pickupQrToken) && <div className="mt-6 rounded-2xl border-2 border-dashed border-brand-400 bg-brand-50 p-4 text-center">
        <p className="text-sm font-semibold text-brand-900">Code de retrait à présenter au comptoir</p>
        {pickupCode && <><p className="mt-3 text-xs text-slate-600">Code manuel</p><code className="mt-1 block text-3xl font-bold tracking-[0.3em] text-brand-800">{pickupCode}</code></>}
        {pickupQrToken && <div className="mt-4 flex flex-col items-center gap-2"><p className="text-xs text-slate-600">Ou présentez ce QR code</p><div className="rounded-xl bg-white p-3"><QRCodeSVG value={pickupQrToken} size={176} level="M" marginSize={2} title="QR code de retrait" /></div></div>}
        {pickupCodeExpiresAt && <p className="mt-3 text-xs text-slate-600">Valable jusqu’au {new Date(pickupCodeExpiresAt).toLocaleString("fr-TN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(":", "h")}.</p>}
        <p className="mt-2 text-xs text-slate-600">Le code manuel et le QR donnent le même droit de retrait, une seule fois.</p>
      </div>}
      {pickupEligible && order.status === "READY" && !pickupCode && !pickupQrToken && <p role="status" className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Le code de retrait a expiré. Contactez le restaurant pour vérifier votre commande.</p>}
      {pickupEligible && order.pickupClaimedAt && <p className="mt-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">Retrait confirmé. Merci et bon appétit !</p>}
      {rejectionMessage && <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{rejectionMessage}</p>}
      {order.status !== "REJECTED" && order.cancelReason && <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Motif de l’annulation : {order.cancelReason}</p>}
      {order.status === "CLOSED_STALE" && closureReason && <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Commande clôturée : {closureReason}</p>}
      <h2 className="mt-7 font-semibold">Votre panier</h2>
      <ul className="mt-2 divide-y divide-slate-100">{order.lines.map((line, index) => <li key={`${line.dishName}-${index}`} className="flex justify-between py-2 text-sm"><span>{line.quantity} × {line.dishName}</span></li>)}</ul>
      <div className="mt-3 flex justify-between border-t border-slate-100 pt-3 font-bold"><span>Total</span><span>{money(order.total)}</span></div>
      <h2 className="mt-7 font-semibold">Étapes</h2>
      <ol className="mt-3 space-y-3">{order.events.map((event, index) => <li key={`${event.toStatus}-${index}`} className="flex items-start gap-3 text-sm"><span className="mt-1 h-2.5 w-2.5 rounded-full bg-brand-600" /><span>{labelFor(event.toStatus)} <span className="text-slate-500">· {new Date(event.createdAt).toLocaleTimeString("fr-TN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</span>{event.reason && !["REJECTED", "CANCELLED_BEFORE_PREPARATION", "CANCELLED_AFTER_PREPARATION", "CLOSED_STALE"].includes(event.toStatus) && <span className="mt-1 block text-amber-800">Motif : {event.reason}</span>}</span></li>)}</ol>
      <p className="mt-6 text-xs text-slate-500">Le suivi s’actualise automatiquement. Le paiement est en espèces : avant le retrait au comptoir ou auprès du livreur avant la livraison finale.</p>
    </section>
  </main>;
}
function labelFor(status: string) {
  return ({ PENDING: "Commande reçue", ACCEPTED: "Commande acceptée", REJECTED: "Commande refusée", EXPIRED: "Commande expirée", IN_PREPARATION: "Préparation commencée", READY: "Commande prête", OUT_FOR_DELIVERY: "Commande en livraison", COMPLETED: "Commande terminée", PAYMENT_RECONCILIATION: "Paiement à régulariser", CLOSED_STALE: "Commande clôturée (fin de journée)", CANCELLED_BEFORE_PREPARATION: "Annulée avant préparation", CANCELLED_AFTER_PREPARATION: "Annulée après préparation" } as Record<string, string>)[status] ?? status;
}
