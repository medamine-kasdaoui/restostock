"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Alert } from "@/components/ui/States";
import { api, ApiError } from "@/lib/api-client";
import { firebaseApp, PUSH_CONFIGURED, VAPID_KEY } from "@/lib/firebase";
import { PUSH_CHANGED_EVENT } from "@/components/pwa/NativePushRuntime";
import { isNativeApp, nativePermission, registerNativeToken, requestNativePermission, unregisterNativeToken } from "@/lib/native-push";

const SW_URL = "/firebase-messaging-sw.js";
const SW_SCOPE = "/firebase-cloud-messaging-push-scope";
const TOKEN_KEY = "rs_fcm_token";

type State = "checking" | "unsupported" | "blocked" | "off" | "on";

function storedToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
function rememberToken(token: string | null) {
  try { if (token) localStorage.setItem(TOKEN_KEY, token); else localStorage.removeItem(TOKEN_KEY); } catch { /* navigation privee : tant pis */ }
}

/** Attend que le service worker soit actif (sinon l'abonnement push echoue). */
async function activeRegistration(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE, updateViaCache: "none" });
  if (reg.active) return reg;
  const worker = reg.installing ?? reg.waiting;
  if (!worker) return reg;
  await new Promise<void>((resolve) => {
    worker.addEventListener("statechange", () => { if (worker.state === "activated") resolve(); });
    if (worker.state === "activated") resolve();
  });
  return reg;
}

/**
 * Notifications push (Firebase Cloud Messaging) : « recevoir une alerte sur cet appareil »,
 * meme quand l'application est fermee. Chaque personne l'active elle-meme, appareil par appareil.
 */
export function PushNotifications() {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Etat initial : supporte ? deja autorise ? deja active sur cet appareil ?
  useEffect(() => {
    let alive = true;
    if (isNativeApp()) {
      // Application Android : l'autorisation et le jeton viennent du systeme, pas du navigateur.
      nativePermission()
        .then((p) => { if (alive) setState(p === "denied" ? "blocked" : p === "granted" && storedToken() ? "on" : "off"); })
        .catch(() => alive && setState("unsupported"));
      return () => { alive = false; };
    }
    if (!PUSH_CONFIGURED) return;
    (async () => {
      const { isSupported } = await import("firebase/messaging");
      if (!alive) return;
      if (!(await isSupported()) || !("Notification" in window)) return setState("unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      setState(Notification.permission === "granted" && storedToken() ? "on" : "off");
    })().catch(() => alive && setState("unsupported"));
    return () => { alive = false; };
  }, []);

  const enable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      if (isNativeApp()) {
        if (!(await requestNativePermission())) { setState((await nativePermission()) === "denied" ? "blocked" : "off"); return; }
        const token = await registerNativeToken();
        await api("/push/tokens", { method: "POST", body: { token, platform: "android" } });
        rememberToken(token);
        setState("on");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      const { getMessaging, getToken } = await import("firebase/messaging");
      const reg = await activeRegistration();
      const token = await getToken(getMessaging(firebaseApp()), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
      if (!token) throw new Error("Aucun jeton reçu.");
      await api("/push/tokens", { method: "POST", body: { token } });
      rememberToken(token);
      setState("on");
      window.dispatchEvent(new Event(PUSH_CHANGED_EVENT));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Impossible d'activer les notifications sur cet appareil.");
    } finally {
      setBusy(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const token = storedToken();
      if (token) await api("/push/tokens", { method: "DELETE", body: { token } });
      if (isNativeApp()) {
        await unregisterNativeToken().catch(() => undefined);
        rememberToken(null);
        setState("off");
        return;
      }
      const { getMessaging, deleteToken } = await import("firebase/messaging");
      await deleteToken(getMessaging(firebaseApp())).catch(() => undefined);
      rememberToken(null);
      setState("off");
      window.dispatchEvent(new Event(PUSH_CHANGED_EVENT));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Impossible de désactiver les notifications.");
    } finally {
      setBusy(false);
    }
  }, []);

  if ((!PUSH_CONFIGURED && !isNativeApp()) || state === "checking" || state === "unsupported") return null;

  return (
    <Card>
      <CardTitle>Notifications sur cet appareil</CardTitle>
      <p className="mb-4 text-sm text-slate-600">
        {state === "on" && "Activées : vous êtes prévenu(e) des demandes et décisions de congé et des rappels de pointage, même application fermée."}
        {state === "off" && "Recevez une alerte sur cet appareil pour les demandes et décisions de congé et les rappels de pointage."}
        {state === "blocked" && (isNativeApp()
          ? "Les notifications sont bloquées. Autorisez-les dans Paramètres, Applications, RestoStock, Notifications, puis rouvrez l'application."
          : "Les notifications sont bloquées par le navigateur. Autorisez-les avec l'icône à gauche de l'adresse du site, puis rechargez la page.")}
      </p>
      {error && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}
      {state === "off" && <Button type="button" onClick={enable} loading={busy}>Activer les notifications</Button>}
      {state === "on" && <Button type="button" variant="secondary" onClick={disable} loading={busy}>Désactiver sur cet appareil</Button>}
    </Card>
  );
}
