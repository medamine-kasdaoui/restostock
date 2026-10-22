"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, ApiError } from "@/lib/api-client";
import { Button } from "../ui/Button";
import { Alert } from "../ui/States";

/**
 * Ouvre un inventaire : le serveur fige theorique et compteur a null pour
 * CHAQUE ingredient actif, puis on arrive sur l'ecran de comptage.
 * Un seul inventaire a la fois (conflit gere par le serveur).
 */
export function StartInventoryButton() {
  const router = useRouter();
  const online = useOnlineStatus();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setError(null);
    setLoading(true);
    try {
      const created = await api<{ id: string }>("/stock/inventories", {
        method: "POST",
        body: { label: `Inventaire du ${new Date().toLocaleDateString("fr-FR")}` },
      });
      router.push(`/stock/inventaires/${created.id}`);
      router.refresh();
      return;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible d'ouvrir l'inventaire.");
    }
    setLoading(false);
  }

  return (
    <div>
      <Button onClick={start} loading={loading} disabled={!online}>
        Démarrer un inventaire
      </Button>
      {error && (
        <p className="mt-2" role="alert">
          <Alert tone="error">{error}</Alert>
        </p>
      )}
    </div>
  );
}
