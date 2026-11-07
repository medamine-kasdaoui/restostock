"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/States";
import { api, ApiError } from "@/lib/api-client";
import { dayLabel, LEAVE_TYPE_LABELS, type LeaveView } from "@/lib/staff";

/**
 * Decisions sur MES conges (validé / refusé) que je n'ai pas encore vues.
 * Affiché en haut de tout le module ; « Marquer comme lu » les fait disparaître.
 */
export function LeaveNotifications({ items }: { items: LeaveView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (items.length === 0) return null;

  async function markRead() {
    setBusy(true);
    setError(null);
    try {
      await api("/staff/notifications/read", { method: "POST" });
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Impossible de marquer comme lu. Réessayez.");
    }
    setBusy(false);
  }

  return (
    <section aria-label="Réponses à vos demandes de congé" className="mb-4 space-y-2">
      {items.map((l) => {
        const period = l.startDate === l.endDate ? dayLabel(l.startDate) : `${dayLabel(l.startDate)} → ${dayLabel(l.endDate)}`;
        const approved = l.status === "APPROVED";
        return (
          <Alert key={l.id} tone={approved ? "success" : "warning"}>
            <p className="font-medium">
              Votre demande ({LEAVE_TYPE_LABELS[l.type].toLowerCase()}, {period}) a été {approved ? "validée" : "refusée"}
              {l.decidedByName ? ` par ${l.decidedByName}` : ""}.
            </p>
            {!approved && l.decisionNote && <p className="mt-0.5">Raison : {l.decisionNote}</p>}
          </Alert>
        );
      })}
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="button" variant="secondary" onClick={markRead} loading={busy}>
        Marquer comme lu
      </Button>
    </section>
  );
}
