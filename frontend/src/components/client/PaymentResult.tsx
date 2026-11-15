"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api-client";
import type { ClientPaymentView } from "@/lib/types";
import { Alert } from "../ui/States";

const tnd = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/** Statuts d'une TRANSACTION de paiement (pas ceux de la commande). */
const TXN_LABELS: Record<string, string> = {
  INITIATED: "En attente de paiement",
  SUCCEEDED: "Payée",
  FAILED: "Échouée",
  EXPIRED: "Expirée",
};

/**
 * Etat d'un paiement, relu COTE SERVEUR (GET /client/payments/:id) toutes les
 * 2 secondes jusqu a ce que la transaction ne soit plus « en attente ».
 * Le serveur interroge au besoin la passerelle : le navigateur n'affiche jamais
 * un succes qu il aurait declare lui-meme.
 */
export function PaymentResult({ transactionId, mode }: { transactionId: string; mode: "success" | "cancel" }) {
  const [view, setView] = useState<ClientPaymentView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const data = await api<ClientPaymentView>(`/client/payments/${encodeURIComponent(transactionId)}`);
        if (cancelled) return;
        setView(data);
        const settled = data.payment.status !== "INITIATED";
        if (!settled && attempts < 20) {
          timer.current = setTimeout(() => {
            setAttempts((n) => n + 1);
            void poll();
          }, 2000);
        }
      } catch (err) {
        if (cancelled) return;
        // 404 : paiement d'un autre compte ou jeton invalide.
        setError(err instanceof ApiError ? err.message : "Impossible de vérifier le paiement.");
      }
    }

    void poll();
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [transactionId, attempts]);

  if (error) {
    return (
      <div className="space-y-4">
        <Alert tone="error">{error}</Alert>
        <Link href="/client/commandes" className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Mes commandes
        </Link>
      </div>
    );
  }

  if (!view) {
    return <p className="text-sm text-slate-600" role="status">Vérification du paiement en cours…</p>;
  }

  const paid = view.payment.status === "SUCCEEDED";
  const failed = view.payment.status === "FAILED" || view.payment.status === "EXPIRED";
  const pending = view.payment.status === "INITIATED";

  return (
    <div className="space-y-4">
      <dl className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-slate-600">Montant</dt>
          <dd className="font-semibold text-slate-900">{tnd.format(view.payment.amount)} {view.payment.currency}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-slate-600">Statut</dt>
          <dd className="font-semibold text-slate-900">
            {TXN_LABELS[view.payment.status] ?? view.payment.statusLabel}
          </dd>
        </div>
        {view.order && (
          <div className="flex justify-between gap-3">
            <dt className="text-slate-600">Commande</dt>
            <dd className="text-slate-900">n° {view.order.dailyNumber}</dd>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <dt className="text-slate-600">Référence</dt>
          <dd className="truncate text-slate-900">{view.payment.providerReference}</dd>
        </div>
      </dl>

      {pending && (
        <Alert tone="warning">
          Paiement en cours de confirmation… nous vérifions son statut auprès du serveur. Cette page se met à jour automatiquement.
        </Alert>
      )}
      {paid && <Alert tone="success">Paiement confirmé. Merci ! Votre commande est enregistrée.</Alert>}
      {failed && (
        <Alert tone="error">
          {view.payment.failureReason ?? "Le paiement n'a pas abouti."}
          {mode === "cancel" && " Vous pouvez réessayer depuis votre commande."}
        </Alert>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        <Link
          href={view.order ? `/client/commandes/${view.order.id}` : "/client/commandes"}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"
        >
          {view.order ? "Voir ma commande" : "Mes commandes"}
        </Link>
        <Link
          href="/m/lejasmin"
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Retour au menu
        </Link>
      </div>
    </div>
  );
}
