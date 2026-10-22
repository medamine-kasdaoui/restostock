"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, ApiError } from "@/lib/api-client";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";

/**
 * Marque une alerte comme resolue (prise en compte : commande passee, lot jete…).
 * L'alerte redevient OUVERTE automatiquement si le problem revient
 * (le serveur re-evalue les seuils apres chaque mouvement).
 */
export function ResolveAlertButton({ alertId }: { alertId: string }) {
  const router = useRouter();
  const online = useOnlineStatus();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resolve() {
    setError(null);
    setLoading(true);
    try {
      await api(`/stock/alerts/${alertId}/resolve`, { method: "POST" });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de résoudre l'alerte.");
    }
    setLoading(false);
    setOpen(false);
  }

  return (
    <div>
      <Button variant="secondary" onClick={() => setOpen(true)} loading={loading} disabled={!online}>
        Marquer résolue
      </Button>
      {error && (
        <p className="mt-1 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={open}
        title="Marquer cette alerte comme résolue ?"
        confirmLabel="Résoudre"
        loading={loading}
        onConfirm={resolve}
        onCancel={() => setOpen(false)}
      >
        L’alerte quitte la liste « à traiter ». Si le stock repasse sous le seuil ou qu’une péremption approche, elle rouvrira automatiquement.
      </ConfirmDialog>
    </div>
  );
}
