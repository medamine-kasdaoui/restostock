"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/States";
import { api, ApiError } from "@/lib/api-client";
import { firebaseApp, PUSH_CONFIGURED, VAPID_KEY } from "@/lib/firebase";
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
  const router = useRouter();
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ title: string; body: string } | null>(null);

  // Etat initial : supporte ? deja autorise ? deja active sur cet appareil ?
  useEffect(() => {
    let alive = true;
    if (isNativeApp()) {
      // Application Android : l'autorisation et le jeton viennent du systeme, pas du navigateur.
      nativePermission()
        .then((p) => {
          const token = storedToken();
          // Re-declare le jeton a chaque ouverture : suit la rotation FCM et repare une ligne mal enregistree.
          if (p === "granted" && token) void api("/push/tokens", { method: "POST", body: { token, platform: "android" } }).catch(() => undefined);
          if (alive) setState(p === "denied" ? "blocked" : p === "granted" && token ? "on" : "off");
        })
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

  // Message recu pendant que l'application est ouverte : petit message + mise a jour de la page.
  useEffect(() => {
    if (state !== "on" || isNativeApp()) return;
    let stop: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const showToast = (m: { title: string; body: string }) => {
      setToast(m);
      clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 8000);
      router.refresh();
    };
    (async () => {
      const { getMessaging, onMessage } = await import("firebase/messaging");
      stop = onMessage(getMessaging(firebaseApp()), (payload) => {
        const d = payload.data ?? {};
        showToast({ title: d.title ?? "Notification", body: d.body ?? "" });
      });
    })().catch(() => undefined);
    return () => { stop?.(); clearTimeout(timer); };
  }, [state, router]);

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
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Impossible de désactiver les notifications.");
    } finally {
      setBusy(false);
    }
  }, []);

  if ((!PUSH_CONFIGURED && !isNativeApp()) || state === "checking" || state === "unsupported") return null;

  return (
    <div className="mb-4 space-y-2">
      {toast && (
        <Alert tone="info">
          <p className="font-medium">{toast.title}</p>
          {toast.body && <p>{toast.body}</p>}
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-700">
          {state === "on" && "Notifications activées sur cet appareil."}
          {state === "off" && "Recevez une alerte sur cet appareil quand une demande de congé est envoyée ou décidée."}
          {state === "blocked" && "Les notifications sont bloquées. Autorisez-les dans les réglages (Android : Paramètres, Applications, RestoStock, Notifications), puis rouvrez l'application."}
        </p>
        {state === "off" && <Button type="button" variant="secondary" onClick={enable} loading={busy}>Activer les notifications</Button>}
        {state === "on" && <Button type="button" variant="secondary" onClick={disable} loading={busy}>Désactiver</Button>}
      </div>
    </div>
  );
}
