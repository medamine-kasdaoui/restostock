"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/States";
import { api } from "@/lib/api-client";
import { firebaseApp, PUSH_CONFIGURED } from "@/lib/firebase";
import { isNativeApp, nativePermission, registerNativeToken, watchNativeMessages } from "@/lib/native-push";

export const PUSH_CHANGED_EVENT = "rs-push-changed";

/**
 * Écoute des notifications sur toutes les pages connectées : appli Android (native), ou navigateur
 * déjà activé (une notification reçue appli ouverte n'est pas affichée par le système : petit message ici).
 */
export function NativePushRuntime() {
  const router = useRouter();
  const [toast, setToast] = useState<{ title: string; body: string } | null>(null);
  // Change quand les notifications sont activees/desactivees dans Mon compte : l'ecoute web repart tout de suite.
  const [pushVersion, setPushVersion] = useState(0);
  useEffect(() => {
    const bump = () => setPushVersion((v) => v + 1);
    window.addEventListener(PUSH_CHANGED_EVENT, bump);
    return () => window.removeEventListener(PUSH_CHANGED_EVENT, bump);
  }, []);

  useEffect(() => {
    if (!isNativeApp()) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = watchNativeMessages((message) => {
      if (!active) return;
      setToast(message);
      clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 8000);
      router.refresh();
    }, (url) => { if (active) router.push(url); });

    // Renouveler une inscription existante sans redemander une autorisation à chaque ouverture.
    void (async () => {
      if (await nativePermission() !== "granted" || !localStorage.getItem("rs_fcm_token")) return;
      const token = await registerNativeToken();
      if (!active) return;
      await api("/push/tokens", { method: "POST", body: { token, platform: "android" } });
      if (active) localStorage.setItem("rs_fcm_token", token);
    })().catch(() => undefined);

    return () => { active = false; stop(); clearTimeout(timer); };
  }, [router]);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;
    if (isNativeApp() || !PUSH_CONFIGURED || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    if (!localStorage.getItem("rs_fcm_token")) return;
    void import("firebase/messaging").then(({ getMessaging, onMessage }) => {
      if (!active) return;
      stop = onMessage(getMessaging(firebaseApp()), (payload) => {
        const d = payload.data ?? {};
        setToast({ title: d.title ?? "Notification", body: d.body ?? "" });
        clearTimeout(timer);
        timer = setTimeout(() => setToast(null), 8000);
        router.refresh();
      });
    }).catch(() => undefined);
    return () => { active = false; stop?.(); clearTimeout(timer); };
  }, [router, pushVersion]);

  return toast ? (
    <div className="mb-4" role="status">
      <Alert tone="info">
        <p className="font-medium">{toast.title}</p>
        {toast.body && <p>{toast.body}</p>}
      </Alert>
    </div>
  ) : null;
}
