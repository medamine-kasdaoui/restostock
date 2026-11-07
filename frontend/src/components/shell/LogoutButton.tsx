"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { clearPrivateOfflineCache } from "@/lib/pwa-cache";
import { forgetPushOnThisDevice } from "@/lib/push-client";
import { clearOfflineScope } from "@/lib/offline-outbox";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";

/**
 * Deconnexion : le serveur revoque la session et efface le cookie.
 * Rechargement complet ensuite, pour qu'aucune donnee de la session precedente
 * ne reste en memoire dans la page.
 */
export function LogoutButton({ variant = "ghost", label = "Se déconnecter" }: { variant?: "ghost" | "secondary"; label?: string }) {
  const [loading, setLoading] = useState(false);
  async function logout() {
    setLoading(true);
    await forgetPushOnThisDevice(); // avant la fin de session : la route exige d'etre connecte
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      // Meme en cas d'echec reseau, on quitte l'interface ; la session expirera cote serveur.
    }
    await clearPrivateOfflineCache();
    clearOfflineScope();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- vide la memoire de la page
    window.location.assign("/connexion?deconnecte=1");
  }
  return (
    <Button variant={variant} onClick={logout} loading={loading}>
      {!loading && <Icon name="logout" className="h-4 w-4" />}
      {label}
    </Button>
  );
}
