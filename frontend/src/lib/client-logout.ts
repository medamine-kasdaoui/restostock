import { api } from "@/lib/api-client";
import { clearPrivateOfflineCache } from "@/lib/pwa-cache";
import { clearOfflineScope } from "@/lib/offline-outbox";

/**
 * Deconnexion de l'espace client : API puis purge du cache local (donnees
 * privees hors ligne), retour vers l'ecran de connexion.
 * Partagee par l'en-tete et la barre du bas.
 */
export async function clientLogout(): Promise<void> {
  try {
    await api("/auth/logout", { method: "POST" });
  } catch {
    // Meme en cas d'echec reseau, on quitte l'interface ; la session expirera cote serveur.
  }
  await clearPrivateOfflineCache();
  clearOfflineScope();
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- vide la memoire de la page
  window.location.assign("/client/connexion?deconnecte=1");
}
