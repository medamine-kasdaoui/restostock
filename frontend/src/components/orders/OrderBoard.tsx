"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { api } from "@/lib/api-client";
import { Permission } from "@/lib/permissions";

type Order = {
  id: string; dailyNumber: number; channel: string; status: string; statusLabel: string; paymentStatus: string;
  subtotal: number; deliveryFee: number; total: number; currency: string; customerName: string | null; customerPhone: string | null;
  tableLabel: string | null; estimatedPreparationMinutes: number; createdAt: string; lines: { id: string; dishName: string; quantity: number; unitPrice: number; lineTotal: number; status: string; options: { label: string; type: string }[]; notes: string | null }[];
  delivery: { address: string | null; contactPhone: string | null; status: string } | null;
  payments: { _id?: string; amount: number; cashReceived: number | null; changeReturned: number; reversesPaymentId: string | null; reason: string | null }[];
  incidents: { _id?: string; type: string; description: string; status: string; resolution: string | null }[];
  availableActions: string[];
};
type BoardResponse = { items: Order[]; total: number; defaultPreparationMinutes: number; menuUrl: string };
type PermissionUser = { permissions: string[] };
type DialogKind = "transition-reason" | "pickup-code" | "payment" | "payment-correction" | "incident" | "incident-resolution";
type OrderDialog = { kind: DialogKind; title: string; label: string; order: Order; value: string; action?: string; incidentId?: string; paymentId?: string };
const money = (amount: number) => new Intl.NumberFormat("fr-TN", { style: "currency", currency: "TND", minimumFractionDigits: 3 }).format(amount);
const channelLabels: Record<string, string> = { TABLE: "Sur place", COUNTER: "Comptoir", PICKUP: "À emporter", DELIVERY: "Livraison" };
const statusGroups = [
  { id: "PENDING", label: "À valider", statuses: ["PENDING"] },
  { id: "PREPARATION", label: "Cuisine", statuses: ["ACCEPTED", "IN_PREPARATION"] },
  { id: "READY", label: "Prêtes / livraison", statuses: ["READY", "OUT_FOR_DELIVERY"] },
  { id: "HISTORY", label: "Terminées / annulées", statuses: ["COMPLETED", "REJECTED", "EXPIRED", "CANCELLED_BEFORE_PREPARATION", "CANCELLED_AFTER_PREPARATION"] },
];
const actionLabels: Record<string, string> = { accept: "Accepter", reject: "Refuser", start: "Démarrer la préparation", ready: "Marquer prête", cancel: "Annuler", handover: "Confirmer le retrait", dispatch: "Confier au livreur", deliver: "Confirmer la livraison" };

export function OrderBoard({ user }: { user: PermissionUser }) {
  const [data, setData] = useState<BoardResponse | null>(null);
  const [group, setGroup] = useState("PENDING");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<OrderDialog | null>(null);
  const [dialogError, setDialogError] = useState("");
  const canPay = user.permissions.includes(Permission.PAYMENTS_RECORD);
  const canIncident = [Permission.ORDERS_TAKE, Permission.ORDERS_KITCHEN, Permission.DELIVERY_HANDLE].some(permission => user.permissions.includes(permission));
  const load = useCallback(async () => {
    try { const result = await api<BoardResponse>("/orders?limit=100"); setData(result); setError(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de charger les commandes."); }
  }, []);
  useEffect(() => { const initial = window.setTimeout(() => { void load(); }, 0); const timer = window.setInterval(() => { void load(); }, 12000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [load]);

  function openDialog(next: OrderDialog) { setDialogError(""); setDialog(next); }

  async function runTransition(order: Order, action: string, reason?: string, pickupCode?: string) {
    setBusy(order.id); setError(""); setNotice("");
    try { await api(`/orders/${order.id}/transitions`, { method: "POST", body: { action, reason, pickupCode } }); await load(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Action impossible."); }
    finally { setBusy(null); }
  }

  function transition(order: Order, action: string) {
    if (["reject", "cancel"].includes(action)) {
      openDialog({ kind: "transition-reason", order, action, title: action === "reject" ? "Refuser la commande" : "Annuler la commande", label: action === "reject" ? "Motif du refus" : "Motif de l’annulation", value: "" });
      return;
    }
    if (action === "handover" && order.channel === "PICKUP") {
      openDialog({ kind: "pickup-code", order, action, title: "Confirmer le retrait", label: "Code de retrait", value: "" });
      return;
    }
    void runTransition(order, action);
  }

  function takePayment(order: Order) {
    const remaining = Math.max(0, order.total - order.payments.reduce((sum, payment) => sum + payment.amount, 0));
    openDialog({ kind: "payment", order, title: "Encaisser la commande", label: `Montant reçu en espèces (${order.currency})`, value: String(remaining) });
  }

  function correctPayment(order: Order) {
    const original = [...order.payments].reverse().find(payment => payment._id && !payment.reversesPaymentId && !order.payments.some(row => row.reversesPaymentId === payment._id));
    if (!original?._id) return;
    openDialog({ kind: "payment-correction", order, paymentId: original._id, title: "Corriger un paiement", label: `Motif de correction du paiement de ${money(original.amount)}`, value: "" });
  }

  function reportIncident(order: Order) {
    openDialog({ kind: "incident", order, title: "Signaler un incident", label: "Décrivez l’incident", value: "" });
  }

  function resolveIncident(order: Order, incidentId: string) {
    openDialog({ kind: "incident-resolution", order, incidentId, title: "Résoudre l’incident", label: "Comment l’incident a-t-il été résolu ?", value: "" });
  }

  async function submitDialog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog) return;
    const value = dialog.value.trim();
    if (!value) { setDialogError("Ce champ est obligatoire."); return; }
    if (dialog.kind === "payment" && (!Number.isFinite(Number(value)) || Number(value) <= 0)) {
      setDialogError("Saisissez un montant supérieur à zéro."); return;
    }
    setBusy(dialog.order.id); setDialogError(""); setError(""); setNotice("");
    try {
      if (dialog.kind === "transition-reason") {
        await api(`/orders/${dialog.order.id}/transitions`, { method: "POST", body: { action: dialog.action, reason: value } });
      } else if (dialog.kind === "pickup-code") {
        await api(`/orders/${dialog.order.id}/transitions`, { method: "POST", body: { action: dialog.action, pickupCode: value } });
      } else if (dialog.kind === "payment") {
        const result = await api<{ changeReturned: number }>(`/orders/${dialog.order.id}/payments`, { method: "POST", body: { cashReceived: Number(value), method: "CASH" } });
        setNotice(result.changeReturned > 0 ? `Paiement enregistré. Rendu de monnaie : ${money(result.changeReturned)}.` : "Paiement enregistré.");
      } else if (dialog.kind === "payment-correction" && dialog.paymentId) {
        await api(`/orders/${dialog.order.id}/payments`, { method: "POST", body: { reversesPaymentId: dialog.paymentId, reason: value } });
        setNotice("Correction du paiement enregistrée.");
      } else if (dialog.kind === "incident") {
        await api(`/orders/${dialog.order.id}/incidents`, { method: "POST", body: { type: "OTHER", description: value } });
        setNotice("Incident enregistré.");
      } else if (dialog.kind === "incident-resolution" && dialog.incidentId) {
        await api(`/orders/${dialog.order.id}/incidents/${dialog.incidentId}/resolve`, { method: "POST", body: { resolution: value } });
        setNotice("Incident résolu.");
      }
      setDialog(null);
      await load();
    } catch (failure) {
      setDialogError(failure instanceof Error ? failure.message : "Impossible d’enregistrer cette action.");
    } finally { setBusy(null); }
  }

  const actionPermission: Record<string, string> = { accept: Permission.ORDERS_TAKE, reject: Permission.ORDERS_TAKE, start: Permission.ORDERS_KITCHEN, ready: Permission.ORDERS_KITCHEN, cancel: Permission.ORDERS_CANCEL, handover: Permission.PICKUP_CONFIRM, dispatch: Permission.DELIVERY_HANDLE, deliver: Permission.DELIVERY_HANDLE };

  const selected = statusGroups.find(item => item.id === group) ?? statusGroups[0];
  const items = (data?.items ?? []).filter(order => selected.statuses.includes(order.status));
  return <section className="mt-6">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-100 bg-brand-50 p-4">
      <div><p className="font-semibold text-brand-900">Menu client</p><p className="text-sm text-brand-800">Les plats publiés proviennent des recettes et du stock disponible.</p></div>
      {data?.menuUrl && <Link className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800" href={data.menuUrl} target="_blank">Ouvrir le menu</Link>}
    </div>
    {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
    <nav aria-label="Colonnes des commandes" className="mb-5 flex gap-2 overflow-x-auto pb-1">{statusGroups.map(item => <button key={item.id} type="button" onClick={() => setGroup(item.id)} aria-pressed={group === item.id} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${group === item.id ? "bg-brand-700 text-white" : "border border-slate-300 bg-white text-slate-700"}`}>{item.label}<span className="ml-2 rounded-full bg-black/10 px-2 py-0.5">{(data?.items ?? []).filter(order => item.statuses.includes(order.status)).length}</span></button>)}</nav>
    {!data ? <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600">Chargement des commandes…</div> : items.length === 0 ? <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">Aucune commande dans cette colonne.</div> : <div className="grid gap-4 xl:grid-cols-2">{items.map(order => <article key={order.id} className={`rounded-2xl border bg-white p-5 shadow-sm ${order.status === "PENDING" ? "border-amber-300" : "border-slate-200"}`}>
      <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{channelLabels[order.channel] ?? order.channel}{order.tableLabel ? ` · Table ${order.tableLabel}` : ""}</p><h2 className="mt-1 text-xl font-bold">Commande n° {order.dailyNumber}</h2></div><div className="text-right"><span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold">{order.statusLabel}</span><p className="mt-1 text-xs text-slate-500">{new Date(order.createdAt).toLocaleTimeString("fr-TN", { hour: "2-digit", minute: "2-digit" })}</p></div></header>
      <div className="mt-4 flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{order.customerName || "Client sans compte"}</span>{order.customerPhone && <a className="text-brand-700 underline" href={`tel:${order.customerPhone}`}>{order.customerPhone}</a>}</div>
      {order.delivery?.address && <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm">Livrer à : {order.delivery.address}</p>}
      <ul className="mt-4 divide-y divide-slate-100 border-y border-slate-100">{order.lines.map(line => <li key={line.id} className="py-3"><div className="flex justify-between gap-3 text-sm"><span><strong>{line.quantity} ×</strong> {line.dishName}</span><span>{money(line.lineTotal ?? 0)}</span></div>{line.options.length > 0 && <p className="mt-1 text-xs text-slate-500">{line.options.map(option => option.type === "REMOVAL" ? `Sans ${option.label}` : `+ ${option.label}`).join(" · ")}</p>}{line.notes && <p className="mt-1 text-xs text-slate-500">Note : {line.notes}</p>}</li>)}</ul>
      <div className="mt-3 flex justify-between text-sm"><span>{order.estimatedPreparationMinutes} min (délai standard)</span><strong>{money(order.total)}</strong></div>
      <p className="mt-1 text-xs text-slate-500">Paiement : {order.paymentStatus === "PAID" ? "réglée" : order.paymentStatus === "PARTIAL" ? "partiellement réglée" : "à encaisser en espèces"}</p>
      {order.incidents.some(incident => incident.status === "OPEN") && <div className="mt-3 space-y-2">{order.incidents.filter(incident => incident.status === "OPEN").map(incident => <div key={incident._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 p-2 text-sm text-red-800"><span>Incident · {incident.description}</span>{canIncident && incident._id && <button type="button" onClick={() => void resolveIncident(order, incident._id!)} className="rounded-md border border-red-300 px-2 py-1 text-xs font-semibold">Résoudre</button>}</div>)}</div>}
      <div className="mt-4 flex flex-wrap gap-2">{order.availableActions.filter(action => user.permissions.includes(actionPermission[action])).map(action => <button key={action} type="button" disabled={busy === order.id} onClick={() => void transition(order, action)} className="rounded-lg bg-brand-700 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50">{busy === order.id ? "…" : actionLabels[action] ?? action}</button>)}
        {canPay && order.paymentStatus !== "PAID" && !["REJECTED", "EXPIRED", "CANCELLED_BEFORE_PREPARATION", "CANCELLED_AFTER_PREPARATION"].includes(order.status) && <button type="button" disabled={busy === order.id} onClick={() => void takePayment(order)} className="rounded-lg border border-brand-700 px-3 py-2 text-sm font-semibold text-brand-800 disabled:opacity-50">Encaisser</button>}
        {canPay && order.payments.some(payment => payment._id && !payment.reversesPaymentId && !order.payments.some(row => row.reversesPaymentId === payment._id)) && <button type="button" disabled={busy === order.id} onClick={() => void correctPayment(order)} className="rounded-lg border border-amber-500 px-3 py-2 text-sm font-semibold text-amber-800 disabled:opacity-50">Corriger un paiement</button>}
        {canIncident && !["COMPLETED", "REJECTED", "EXPIRED"].includes(order.status) && <button type="button" disabled={busy === order.id} onClick={() => void reportIncident(order)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">Signaler un incident</button>}
      </div>
    </article>)}</div>}
    <p className="mt-5 text-xs text-slate-500">Actualisation automatique toutes les 12 secondes. Les droits de chaque action sont revérifiés par l’API.</p>
    {dialog && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation"><section role="dialog" aria-modal="true" aria-labelledby="order-dialog-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"><form onSubmit={submitDialog} className="space-y-4"><div><h2 id="order-dialog-title" className="text-xl font-bold text-slate-950">{dialog.title}</h2><p className="mt-1 text-sm text-slate-600">Commande n° {dialog.order.dailyNumber}</p></div><label htmlFor="order-dialog-value" className="block text-sm font-semibold text-slate-800">{dialog.label}</label>{dialog.kind === "payment" ? <input id="order-dialog-value" autoFocus type="number" min="0.001" step="0.001" inputMode="decimal" value={dialog.value} onChange={event => setDialog({ ...dialog, value: event.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200" /> : dialog.kind === "pickup-code" ? <input id="order-dialog-value" autoFocus autoComplete="off" value={dialog.value} onChange={event => setDialog({ ...dialog, value: event.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200" /> : <textarea id="order-dialog-value" autoFocus rows={4} maxLength={500} value={dialog.value} onChange={event => setDialog({ ...dialog, value: event.target.value })} className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2.5 text-slate-950 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200" />}{dialogError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{dialogError}</p>}<div className="flex justify-end gap-2"><button type="button" disabled={busy === dialog.order.id} onClick={() => { setDialog(null); setDialogError(""); }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">Annuler</button><button type="submit" disabled={busy === dialog.order.id || !dialog.value.trim()} className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50">{busy === dialog.order.id ? "Enregistrement…" : "Confirmer"}</button></div></form></section></div>}
  </section>;
}
