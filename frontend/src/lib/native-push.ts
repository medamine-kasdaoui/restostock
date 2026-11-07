import { Capacitor } from "@capacitor/core";

/** Canal de notification Android (le meme identifiant est utilise par le serveur). */
export const ANDROID_CHANNEL_ID = "restostock-equipe";

/** Vrai quand l'appli tourne dans la coque Android (APK), faux dans un navigateur. */
export function isNativeApp(): boolean {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
}

type Handle = { remove: () => Promise<void> };

/**
 * Charge le module du plugin. On renvoie le MODULE (objet ordinaire) et jamais le plugin lui-meme :
 * un plugin Capacitor renvoye par une fonction async serait « attendu » par JavaScript, qui appellerait
 * sa methode .then() inexistante (erreur « then() is not implemented on android »).
 */
async function load() {
  return import("@capacitor/push-notifications");
}

/** Etat de l'autorisation Android : granted / denied / prompt. */
export async function nativePermission(): Promise<"granted" | "denied" | "prompt"> {
  const { PushNotifications } = await load();
  const r = await PushNotifications.checkPermissions();
  return r.receive === "granted" ? "granted" : r.receive === "denied" ? "denied" : "prompt";
}

/** Demande l'autorisation (Android 13+ : fenetre systeme). Renvoie vrai si accordee. */
export async function requestNativePermission(): Promise<boolean> {
  const { PushNotifications } = await load();
  return (await PushNotifications.requestPermissions()).receive === "granted";
}

/** Inscrit l'appareil aupres de Firebase et renvoie son jeton. Cree aussi le canal de notification. */
export async function registerNativeToken(): Promise<string> {
  const { PushNotifications: push } = await load();
  await push.createChannel({
    id: ANDROID_CHANNEL_ID,
    name: "Équipe : congés et planning",
    description: "Demandes de congé et décisions",
    importance: 5,
    visibility: 1,
    vibration: true,
  });
  const handles: Handle[] = [];
  const cleanup = () => handles.forEach((h) => void h.remove());
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error("Délai dépassé : aucun jeton reçu.")); }, 20000);
    push.addListener("registration", (t) => { clearTimeout(timer); cleanup(); resolve(t.value); }).then((h) => handles.push(h));
    push.addListener("registrationError", (e) => { clearTimeout(timer); cleanup(); reject(new Error(e.error)); }).then((h) => handles.push(h));
    push.register().catch((e) => { clearTimeout(timer); cleanup(); reject(e); });
  });
}

/** Retire l'inscription Firebase de cet appareil (jeton invalide ensuite). */
export async function unregisterNativeToken(): Promise<void> {
  const { PushNotifications } = await load();
  await PushNotifications.unregister();
}

/**
 * Ecoute les notifications : `onForeground` quand l'appli est ouverte, `onOpen(url)` quand
 * la personne touche une notification (appli en arriere-plan ou fermee).
 */
export function watchNativeMessages(
  onForeground: (m: { title: string; body: string }) => void,
  onOpen: (url: string) => void,
): () => void {
  const handles: Handle[] = [];
  let stopped = false;
  void load().then(async ({ PushNotifications: push }) => {
    const a = await push.addListener("pushNotificationReceived", (n) => {
      onForeground({ title: n.title ?? n.data?.title ?? "Notification", body: n.body ?? n.data?.body ?? "" });
    });
    const b = await push.addListener("pushNotificationActionPerformed", (action) => {
      const url = action.notification.data?.url;
      if (typeof url === "string" && url.startsWith("/") && !url.startsWith("//") && !url.includes("\\")) onOpen(url);
    });
    if (stopped) { void a.remove(); void b.remove(); } else handles.push(a, b);
  }).catch(() => undefined);
  return () => { stopped = true; handles.forEach((h) => void h.remove()); };
}
