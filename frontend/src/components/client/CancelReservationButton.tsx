"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "@/lib/api-client";
import { Alert } from "../ui/States";

/**
 * Annulation d'une reservation par SON client.
 * Confirmation explicite (action irreversible) puis rechargement de la liste.
 */
export function CancelReservationButton({ id, reference }: { id: string; reference: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setLoading(true);
    setError(null);
    try {
      await api(`/client/reservations/${encodeURIComponent(id)}/cancel`, { method: "POST", body: {} });
      setConfirming(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Une erreur inattendue est survenue.");
    } finally {
      setLoading(false);
    }
  }

  if (error) return <Alert tone="error">{error}</Alert>;

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        Annuler cette réservation
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
      <p className="text-red-900">Annuler la réservation {reference} ?</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={cancel}
          disabled={loading}
          className="inline-flex min-h-11 items-center rounded-lg bg-red-700 px-3 font-semibold text-white hover:bg-red-800 disabled:opacity-60"
        >
          {loading ? "Annulation…" : "Oui, annuler"}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={loading}
          className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          Retour
        </button>
      </div>
    </div>
  );
}
