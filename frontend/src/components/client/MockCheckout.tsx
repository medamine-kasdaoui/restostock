"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "@/lib/api-client";
import { Alert } from "../ui/States";

const tnd = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/**
 * Guichet de TEST (PAYMENT_PROVIDER=mock) : il imite une page de passerelle.
 * Aucune donnee de carte n'est saisie ici — on appelle simplement l'API qui
 * fabrique puis VERIFIE la signature HMAC (meme chemin qu'un vrai webhook).
 * N'existe pas en production : la route backend refuse sinon.
 */
export function MockCheckout({
  reference,
  transactionId,
  amount,
  currency,
  dailyNumber,
  alreadySettled,
}: {
  reference: string;
  transactionId: string | null;
  amount: number | null;
  currency: string;
  dailyNumber: number | null;
  alreadySettled: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState<"success" | "failed" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pay(outcome: "success" | "failed") {
    setLoading(outcome);
    setError(null);
    try {
      await api(`/public/payments/mock/${encodeURIComponent(reference)}`, { method: "POST", body: { outcome } });
      // Retour sur les pages dediees, qui relisent l'etat COTE SERVEUR.
      const target = outcome === "success" ? "/payment/success" : "/payment/cancel";
      router.replace(transactionId ? `${target}?txn=${encodeURIComponent(transactionId)}` : target);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Une erreur inattendue est survenue.");
      setLoading(null);
    }
  }

  if (alreadySettled) {
    return (
      <div className="space-y-4">
        <Alert tone="success">Ce paiement a déjà été traité.</Alert>
        <button
          type="button"
          onClick={() => router.replace(transactionId ? `/payment/success?txn=${encodeURIComponent(transactionId)}` : "/client/commandes")}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"
        >
          Voir l'état du paiement
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}

      <dl className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-slate-600">Montant</dt>
          <dd className="font-semibold text-slate-900">
            {amount !== null ? `${tnd.format(amount)} ${currency}` : "—"}
          </dd>
        </div>
        {dailyNumber !== null && (
          <div className="flex justify-between gap-3">
            <dt className="text-slate-600">Commande</dt>
            <dd className="text-slate-900">n° {dailyNumber}</dd>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <dt className="text-slate-600">Référence</dt>
          <dd className="truncate text-slate-900">{reference}</dd>
        </div>
      </dl>

      <p className="text-xs text-slate-600">
        Environnement de démonstration : aucun paiement réel n'est effectué et aucune carte n'est enregistrée.
      </p>

      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => pay("success")}
          disabled={loading !== null}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
        >
          {loading === "success" ? "Paiement…" : "Payer"}
        </button>
        <button
          type="button"
          onClick={() => pay("failed")}
          disabled={loading !== null}
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {loading === "failed" ? "Traitement…" : "Simuler un échec"}
        </button>
      </div>
    </div>
  );
}
