"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { formatTnd as money } from "@/lib/currency.mjs";
import { Permission } from "@/lib/permissions";
import { mayShowCompletionAction } from "./completion-action-policy.mjs";
import { mayCollectPayment, mayCorrectPayment, quoteCashPayment } from "./payment-action-policy.mjs";
import { canAssignDelivery as isDeliveryAssignable, channelDisplayLabel, formatOrderReference, isClosureReasonIncomplete, isOrderLate, normalizeRequiredReason, orderActionLabel, orderBelongsToTab, orderTabsForRole, roleCanSeeDeliveryDetails, roleCanSeeFinance } from "./order-board-policy.mjs";
import { hasCompletionAction, normalizeOrderBoardResponse } from "./order-board-data.mjs";
import { isRejectionFormIncomplete, normalizeRejectionText, OrderRejectionDialog, type RejectionReasonCode } from "./OrderRejectionDialog.mjs";

type Order = {
  id: string; dailyNumber: number; businessDate: string; channel: string; status: string; statusLabel: string; paymentStatus?: string;
  subtotal?: number; deliveryFee?: number; total?: number; currency?: string; customerName?: string | null; customerPhone?: string | null;
  tableLabel: string | null; estimatedPreparationMinutes: number; createdAt: string; cancelReason?: string | null; lines: { id: string; dishName: string; quantity: number; unitPrice?: number; lineTotal?: number; status: string; options: { label: string; type: string }[]; notes: string | null }[];
  delivery: { address: string | null; contactPhone: string | null; status: string; driverMembershipId?: string | null } | null;
  payments?: { _id?: string; amount: number; cashReceived: number | null; changeReturned: number; reversesPaymentId: string | null; reason: string | null }[];
  incidents?: { _id?: string; type: string; description: string; status: string; resolution: string | null }[];
  availableActions: string[];
};
type BoardResponse = { items: Order[]; toClose: Order[]; total: number; defaultPreparationMinutes: number; menuUrl: string };
type PermissionUser = { role: string | null; permissions: string[] };
type Courier = { membershipId: string; name: string };
type Dialog = { kind: "reason" | "payment" | "correction" | "incident" | "resolve" | "pickup" | "close-stale"; order: Order; action?: string; incidentId?: string; paymentId?: string };

const actionLabels: Record<string, string> = { accept: "Accepter", reject: "Refuser", start: "Démarrer la préparation", ready: "Terminer la préparation", cancel: "Annuler", handover: "Confirmer le retrait", dispatch: "Récupérée", deliver: "Confirmer la livraison" };
const actionPermission: Record<string, string> = { accept: Permission.ORDERS_TAKE, reject: Permission.ORDERS_TAKE, start: Permission.ORDERS_KITCHEN, ready: Permission.ORDERS_KITCHEN, cancel: Permission.ORDERS_CANCEL, handover: Permission.PICKUP_CONFIRM, dispatch: Permission.DELIVERY_HANDLE, deliver: Permission.DELIVERY_HANDLE };
const PICKUP_CODE_PATTERN = /^(?:\d{6}|rs1\.[a-f0-9]{24}\.[A-Za-z0-9_-]{43})$/i;
const finalStatuses = ["COMPLETED", "PAYMENT_RECONCILIATION", "REJECTED", "EXPIRED", "CANCELLED_BEFORE_PREPARATION", "CANCELLED_AFTER_PREPARATION", "CLOSED_STALE"];

export function OrderBoard({ user }: { user: PermissionUser }) {
  const role = user.role ?? "";
  const groups = orderTabsForRole(role);
  const [data, setData] = useState<BoardResponse | null>(null);
  const [group, setGroup] = useState(groups[0].id);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [dialogValue, setDialogValue] = useState("");
  const [rejectReasonCode, setRejectReasonCode] = useState<RejectionReasonCode>("");
  const [incidentType, setIncidentType] = useState("OTHER");
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const canPay = user.permissions.includes(Permission.PAYMENTS_RECORD);
  const canCorrectPayment = user.permissions.includes(Permission.PAYMENTS_CORRECT);
  const canReportIncident = user.permissions.includes(Permission.ORDERS_INCIDENTS_REPORT);
  const canResolveIncident = user.permissions.includes(Permission.ORDERS_INCIDENTS_RESOLVE);
  const canAssignDelivery = user.permissions.includes(Permission.DELIVERY_ASSIGN);
  const canCloseStale = user.permissions.includes(Permission.ORDERS_CLOSE_STALE);
  const isChef = !roleCanSeeFinance(role);
  const isCourier = user.role === "LIVREUR";

  const load = useCallback(async () => {
    try {
      const [result, toCloseResult] = await Promise.all([
        api<BoardResponse>("/orders?limit=100"),
        canCloseStale ? api<{ items: Order[] }>("/orders/to-close?limit=100") : Promise.resolve({ items: [] as Order[] }),
      ]);
      // The API intentionally omits financial fields for chefs. Normalize every
      // collection at the boundary so partial role-specific views remain render-safe.
      setData(normalizeOrderBoardResponse({ ...result, toClose: toCloseResult.items }) as BoardResponse);
      setError("");
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de charger les commandes."); }
  }, [canCloseStale]);
  useEffect(() => { const initial = window.setTimeout(() => { void load(); }, 0); const timer = window.setInterval(() => { void load(); }, 12000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [load]);
  useEffect(() => {
    if (!canAssignDelivery) return;
    const initial = window.setTimeout(() => { void api<{ couriers: Courier[] }>("/orders/deliveries/assignment-options").then(result => setCouriers(result.couriers)).catch(reason => setError(reason instanceof Error ? reason.message : "Impossible de charger les livreurs.")); }, 0);
    return () => window.clearTimeout(initial);
  }, [canAssignDelivery]);

  function openDialog(next: Dialog) {
    setDialog(next);
    setError("");
    setIncidentType("OTHER");
    setRejectReasonCode("");
    if (next.kind === "payment") {
      const paid = (next.order.payments ?? []).reduce((sum, payment) => sum + payment.amount, 0);
      setDialogValue(String(Math.max(0, (next.order.total ?? 0) - paid)));
    } else setDialogValue("");
  }
  async function transition(order: Order, action: string, pickupCodeInput?: string, reason?: string, extra: Record<string, unknown> = {}) {
    setBusy(order.id); setError("");
    try {
      await api(`/orders/${order.id}/transitions`, { method: "POST", body: { action, ...extra, ...(reason ? { reason } : {}), ...(pickupCodeInput ? { pickupCode: pickupCodeInput.trim() } : {}) } });
      setDialog(null); setNotice("Commande mise à jour."); await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Action impossible."); }
    finally { setBusy(null); }
  }
  async function submitDialog(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog) return;
    const order = dialog.order;
    if (dialog.kind === "pickup") {
      await transition(order, "handover", dialogValue.trim());
      return;
    }
    if (dialog.kind === "reason" && dialog.action === "reject") {
      if (isRejectionFormIncomplete(rejectReasonCode, dialogValue)) return;
      const reasonText = normalizeRejectionText(dialogValue);
      await transition(order, "reject", undefined, undefined, { reasonCode: rejectReasonCode, ...(rejectReasonCode === "OTHER" ? { reasonText } : {}) });
      return;
    }
    setBusy(order.id); setError("");
    try {
      if (dialog.kind === "reason") {
        await transition(order, dialog.action!, undefined, dialogValue.trim());
        return;
      }
      if (dialog.kind === "close-stale") {
        if (isClosureReasonIncomplete(dialogValue)) return;
        await api(`/orders/${order.id}/close-stale`, { method: "POST", body: { reason: normalizeRequiredReason(dialogValue) } });
        setNotice("Commande clôturée avec son motif.");
      } else if (dialog.kind === "payment") {
        const result = await api<{ changeReturned: number }>(`/orders/${order.id}/payments`, { method: "POST", body: { cashReceived: Number(dialogValue), method: "CASH" } });
        setNotice(result.changeReturned > 0 ? `Paiement enregistré. Rendu à remettre : ${money(result.changeReturned)}.` : "Paiement enregistré.");
      } else if (dialog.kind === "correction") {
        await api(`/orders/${order.id}/payments`, { method: "POST", body: { reversesPaymentId: dialog.paymentId, reason: dialogValue.trim() } });
        setNotice("Correction de paiement enregistrée.");
      } else if (dialog.kind === "incident") {
        await api(`/orders/${order.id}/incidents`, { method: "POST", body: { type: incidentType, description: dialogValue.trim() } });
        setNotice("Incident signalé.");
      } else {
        await api(`/orders/${order.id}/incidents/${dialog.incidentId}/resolve`, { method: "POST", body: { resolution: dialogValue.trim() } });
        setNotice("Incident marqué comme traité.");
      }
      setDialog(null); await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Action impossible."); }
    finally { setBusy(null); }
  }
  async function assignDelivery(order: Order, membershipId: string) {
    if (!membershipId) return;
    setBusy(order.id); setError("");
    try { await api(`/orders/${order.id}/assignment`, { method: "POST", body: { membershipId } }); setNotice("Livraison affectée au livreur."); await load(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Affectation impossible."); }
    finally { setBusy(null); }
  }

  const selected = groups.find(item => item.id === group) ?? groups[0];
  const sourceOrders = data?.items ?? [];
  const toCloseOrders = data?.toClose ?? [];
  const inSelectedGroup = (order: Order, tab = selected) => orderBelongsToTab(order, tab, role);
  const items = selected.id === "STALE" ? toCloseOrders : sourceOrders.filter(order => inSelectedGroup(order));
  const countForTab = (tab: typeof groups[number]) => tab.id === "STALE" ? toCloseOrders.length : sourceOrders.filter(order => inSelectedGroup(order, tab)).length;
  const isStaleView = selected.id === "STALE";
  const dialogPaymentRemaining = dialog?.kind === "payment" ? Math.max(0, (dialog.order.total ?? 0) - (dialog.order.payments ?? []).reduce((sum, payment) => sum + payment.amount, 0)) : 0;
  const paymentQuote = quoteCashPayment(dialogValue, dialogPaymentRemaining);
  const actionVisible = (action: string, order: Order) => user.permissions.includes(actionPermission[action]) && mayShowCompletionAction(action, order.paymentStatus ?? "DUE");
  const dialogInvalid = dialog?.kind === "close-stale"
    ? isClosureReasonIncomplete(dialogValue)
    : (dialog?.kind === "reason" && dialog.action !== "reject" || dialog?.kind === "correction" || dialog?.kind === "incident" || dialog?.kind === "resolve")
      ? !dialogValue.trim()
      : false;

  return <section className="mt-6">
    {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
    {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}<button type="button" className="ml-3 font-semibold underline" onClick={() => setNotice("")}>Fermer</button></p>}
    <nav aria-label="Colonnes des commandes" className="mb-5 flex gap-2 overflow-x-auto pb-1">{groups.map(item => <button key={item.id} type="button" onClick={() => setGroup(item.id)} aria-pressed={group === item.id} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${group === item.id ? "bg-brand-700 text-white" : "border border-slate-300 bg-white text-slate-700"}`}>{item.label}<span className="ml-2 rounded-full bg-black/10 px-2 py-0.5">{countForTab(item)}</span></button>)}</nav>
    {isStaleView && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">Ces commandes restent ouvertes jusqu’à une clôture manuelle avec motif. Les paiements enregistrés sont conservés ; aucune annulation de paiement n’est faite ici.</p>}
    {!data ? <div className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600">Chargement des commandes…</div> : items.length === 0 ? <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">Aucune commande dans cette colonne.</div> : <div className={isChef ? "grid min-w-0 gap-4 md:grid-cols-3" : "grid min-w-0 gap-4 xl:grid-cols-2"}>{items.map(order => { const late = isOrderLate(order); return <article key={order.id} className={`min-w-0 rounded-2xl border bg-white p-5 shadow-sm ${late ? "border-red-400 ring-1 ring-red-100" : order.status === "PENDING" ? "border-amber-300" : "border-slate-200"}`}>
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{channelDisplayLabel(order.channel, order.tableLabel)}</p><h2 className="mt-1 break-words text-xl font-bold">Commande {formatOrderReference(order.dailyNumber, order.businessDate)}</h2>{late && <span role="status" className="mt-2 inline-flex rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-800">En retard</span>}</div><div className="shrink-0 text-right"><span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold">{order.statusLabel}</span><p className="mt-1 text-xs text-slate-500">{new Date(order.createdAt).toLocaleTimeString("fr-TN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</p></div></header>
      {order.cancelReason && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Motif : {order.cancelReason}</p>}
      {!isChef && <div className="mt-4 flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{order.customerName || "Client sans compte"}</span>{order.customerPhone && <a className="text-brand-700 underline" href={`tel:${order.customerPhone}`}>{order.customerPhone}</a>}</div>}
      {order.delivery?.address && roleCanSeeDeliveryDetails(role) && <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm">Livrer à : {order.delivery.address}</p>}
      {!isStaleView && canAssignDelivery && order.channel === "DELIVERY" && <label className="mt-3 block text-sm font-medium">Livreur affecté
        <select aria-label={`Livreur affecté commande ${order.dailyNumber}`} value={order.delivery?.driverMembershipId ?? ""} disabled={busy === order.id || couriers.length === 0 || !isDeliveryAssignable(order.status)} onChange={event => void assignDelivery(order, event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:cursor-not-allowed disabled:bg-slate-100">
          <option value="">Choisir un livreur</option>{couriers.map(courier => <option key={courier.membershipId} value={courier.membershipId}>{courier.name}</option>)}
        </select>
      </label>}
      <ul className="mt-4 divide-y divide-slate-100 border-y border-slate-100">{order.lines.map(line => <li key={line.id} className="py-3"><div className="flex justify-between gap-3 text-sm"><span><strong>{line.quantity} ×</strong> {line.dishName}</span>{!isChef && <span>{money(line.lineTotal ?? 0)}</span>}</div>{line.options.length > 0 && <p className="mt-1 text-xs text-slate-500">{line.options.map(option => option.type === "REMOVAL" ? `Sans ${option.label}` : `+ ${option.label}`).join(" · ")}</p>}{line.notes && <p className="mt-1 text-xs text-slate-500">Note : {line.notes}</p>}</li>)}</ul>
      <div className="mt-3 flex justify-between text-sm"><span>{order.estimatedPreparationMinutes} min (délai standard)</span>{!isChef && <strong>{money(order.total ?? 0)}</strong>}</div>
      {!isChef && <p className="mt-1 text-xs text-slate-500">Paiement : {order.paymentStatus === "PAID" ? "réglée" : order.paymentStatus === "PARTIAL" ? "partiellement réglée" : "à encaisser en espèces"}</p>}
      {(order.incidents ?? []).some(incident => incident.status === "OPEN") && <div className="mt-3 space-y-2">{(order.incidents ?? []).filter(incident => incident.status === "OPEN").map(incident => <div key={incident._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 p-2 text-sm text-red-800"><span>Incident · {incident.description}</span>{canResolveIncident && incident._id && <button type="button" onClick={() => openDialog({ kind: "resolve", order, incidentId: incident._id })} className="rounded-md border border-red-300 px-2 py-1 text-xs font-semibold">Résoudre</button>}</div>)}</div>}
      <div className="mt-4 flex min-w-0 flex-wrap gap-2">{!isStaleView && order.availableActions.filter(action => actionVisible(action, order)).map(action => <button key={action} type="button" disabled={busy === order.id} onClick={() => {
        if (action === "handover" && order.channel !== "DELIVERY") { openDialog({ kind: "pickup", order }); return; }
        if (["reject", "cancel"].includes(action)) { openDialog({ kind: "reason", order, action }); return; }
        void transition(order, action);
      }} className="max-w-full whitespace-normal break-words rounded-lg bg-brand-700 px-3 py-2 text-left text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50">{busy === order.id ? "…" : isCourier ? orderActionLabel(action, role) : actionLabels[action] ?? action}</button>)}
        {!isStaleView && mayCollectPayment({ canRecordPayment: canPay, isCourier, status: order.status, paymentStatus: order.paymentStatus }) && <button type="button" disabled={busy === order.id} onClick={() => openDialog({ kind: "payment", order })} className="max-w-full whitespace-normal break-words rounded-lg border border-brand-700 px-3 py-2 text-left text-sm font-semibold text-brand-800 disabled:opacity-50">{isCourier ? "Encaisser à l’adresse" : "Encaisser"}</button>}
        {!isStaleView && !isChef && order.paymentStatus !== "PAID" && hasCompletionAction(order.availableActions) && <p className="basis-full text-sm font-medium text-amber-800">Encaissez la totalité avant de confirmer la remise ou la livraison.</p>}
        {!isStaleView && mayCorrectPayment({ canCorrectPayment, hasUncorrectedPayment: (order.payments ?? []).some(payment => payment._id && !payment.reversesPaymentId && !(order.payments ?? []).some(row => row.reversesPaymentId === payment._id)) }) && <button type="button" disabled={busy === order.id} onClick={() => { const payments = order.payments ?? []; const original = [...payments].reverse().find(payment => payment._id && !payment.reversesPaymentId && !payments.some(row => row.reversesPaymentId === payment._id)); if (original?._id) openDialog({ kind: "correction", order, paymentId: original._id }); }} className="max-w-full whitespace-normal break-words rounded-lg border border-amber-500 px-3 py-2 text-left text-sm font-semibold text-amber-800 disabled:opacity-50">Corriger un paiement</button>}
        {!isStaleView && canReportIncident && !finalStatuses.includes(order.status) && <button type="button" disabled={busy === order.id} onClick={() => openDialog({ kind: "incident", order })} className="max-w-full whitespace-normal break-words rounded-lg border border-slate-300 px-3 py-2 text-left text-sm font-semibold text-slate-700 disabled:opacity-50">Signaler un incident</button>}
        {isStaleView && canCloseStale && <button type="button" disabled={busy === order.id} onClick={() => openDialog({ kind: "close-stale", order })} className="max-w-full whitespace-normal break-words rounded-lg bg-amber-700 px-3 py-2 text-left text-sm font-semibold text-white disabled:opacity-50">Clôturer avec motif</button>}
      </div>
    </article>; })}</div>}
    <p className="mt-5 text-xs text-slate-500">Les commandes se mettent à jour automatiquement.</p>
    {dialog?.kind === "reason" && dialog.action === "reject" ? <OrderRejectionDialog
      orderReference={formatOrderReference(dialog.order.dailyNumber, dialog.order.businessDate)}
      reasonCode={rejectReasonCode}
      reasonText={dialogValue}
      onReasonCodeChange={value => { setRejectReasonCode(value); setDialogValue(""); }}
      onReasonTextChange={setDialogValue}
      onCancel={() => setDialog(null)}
      onSubmit={event => void submitDialog(event)}
      error={error}
      busy={busy === dialog.order.id}
    /> : dialog && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setDialog(null); }}>
      <form role="dialog" aria-modal="true" aria-labelledby="order-dialog-title" onSubmit={event => void submitDialog(event)} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h2 id="order-dialog-title" className="text-lg font-bold">{dialog.kind === "payment" ? "Encaissement en espèces" : dialog.kind === "pickup" ? "Confirmer le retrait" : dialog.kind === "correction" ? "Corriger le paiement" : dialog.kind === "incident" ? "Signaler un incident" : dialog.kind === "resolve" ? "Traiter l’incident" : dialog.kind === "close-stale" ? "Clôturer la commande" : dialog.action === "reject" ? "Refuser la commande" : "Annuler la commande"} · {formatOrderReference(dialog.order.dailyNumber, dialog.order.businessDate)}</h2>
        {dialog.kind === "payment" ? <>
          <p className="mt-2 text-sm text-slate-600">Solde à encaisser : <strong>{money(dialogPaymentRemaining)}</strong>. Le montant reçu doit couvrir ce solde.</p>
          <label htmlFor="cash-received" className="mt-4 block text-sm font-semibold">Montant reçu (DT)</label><input id="cash-received" type="number" min={dialogPaymentRemaining} step="0.001" inputMode="decimal" required value={dialogValue} onChange={event => setDialogValue(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          <p className={`mt-2 text-sm font-semibold ${paymentQuote.sufficient ? "text-emerald-800" : "text-red-700"}`}>{paymentQuote.sufficient ? `Rendu à remettre : ${money(paymentQuote.changeReturned)}` : `Il manque ${money(Math.max(0, dialogPaymentRemaining - Number(dialogValue || 0)))}.`}</p>
        </> : dialog.kind === "pickup" ? <>
          <p className="mt-2 text-sm text-slate-600">Saisissez le code à 6 chiffres affiché sur le suivi client, ou collez le contenu du QR code signé. Le code ne sera utilisable qu’une seule fois.</p>
          <label htmlFor="pickup-code" className="mt-4 block text-sm font-semibold">Code de retrait ou contenu QR</label><input id="pickup-code" type="text" required maxLength={72} pattern={PICKUP_CODE_PATTERN.source} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus value={dialogValue} onChange={event => setDialogValue(event.target.value.trimStart())} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" placeholder="123456 ou rs1.…" />
        </> : dialog.kind === "incident" ? <>
          <label htmlFor="incident-type" className="mt-4 block text-sm font-semibold">Type d’incident</label><select id="incident-type" value={incidentType} onChange={event => setIncidentType(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"><option value="STOCK_OUT">Rupture</option><option value="CUSTOMER_ABSENT">Client absent</option><option value="PREPARATION_ERROR">Erreur de préparation</option><option value="OTHER">Autre / retard</option></select>
          <label htmlFor="dialog-value" className="mt-4 block text-sm font-semibold">Description</label><textarea id="dialog-value" required maxLength={500} value={dialogValue} onChange={event => setDialogValue(event.target.value)} className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </> : <>
          <label htmlFor="dialog-value" className="mt-4 block text-sm font-semibold">{dialog.kind === "resolve" ? "Comment l’incident a-t-il été traité ?" : dialog.kind === "close-stale" ? "Motif de clôture obligatoire (10 caractères minimum)" : "Motif obligatoire"}</label><textarea id="dialog-value" required minLength={dialog.kind === "close-stale" ? 10 : undefined} maxLength={500} value={dialogValue} onChange={event => setDialogValue(event.target.value)} className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2" />{dialog.kind === "close-stale" && <p className="mt-1 text-xs text-slate-500">Minimum après normalisation des espaces.</p>}
        </>}
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy === dialog.order.id} onClick={() => setDialog(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Annuler</button><button type="submit" disabled={busy === dialog.order.id || dialogInvalid || (dialog.kind === "payment" && !paymentQuote.sufficient) || (dialog.kind === "pickup" && !PICKUP_CODE_PATTERN.test(dialogValue.trim()))} className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy === dialog.order.id ? "Enregistrement…" : dialog.kind === "pickup" ? "Valider le retrait" : dialog.kind === "close-stale" ? "Clôturer" : "Confirmer"}</button></div>
      </form>
    </div>}
  </section>;
}
