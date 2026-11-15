import { api } from "./api-client";
import { isNativeApp, unregisterNativeToken } from "./native-push";

/** Meme cle que PushNotifications.tsx : jeton FCM de cet appareil. */
const TOKEN_KEY = "rs_fcm_token";

/**
 * A la deconnexion : cet appareil ne doit plus recevoir les notifications de la personne qui part
 * (navigateur partage). On retire le jeton cote serveur, tant que la session est encore valide.
 * Ne leve jamais d'erreur : se deconnecter ne doit jamais echouer a cause des notifications.
 */
export async function forgetPushOnThisDevice(): Promise<void> {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return;
    await api("/push/tokens", { method: "DELETE", body: { token } }).catch(() => undefined);
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* stockage indisponible : rien a oublier */
  } finally {
    // Android affiche lui-même les alertes : invalider le jeton même si le serveur est inaccessible.
    if (isNativeApp()) await unregisterNativeToken().catch(() => undefined);
  }
}
