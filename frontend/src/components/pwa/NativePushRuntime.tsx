"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/States";
import { api } from "@/lib/api-client";
import { isNativeApp, nativePermission, registerNativeToken, watchNativeMessages } from "@/lib/native-push";

/** Écoute native sur toutes les pages connectées, y compris au démarrage par une notification. */
export function NativePushRuntime() {
  const router = useRouter();
  const [toast, setToast] = useState<{ title: string; body: string } | null>(null);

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

  return toast ? (
    <div className="mb-4" role="status">
      <Alert tone="info">
        <p className="font-medium">{toast.title}</p>
        {toast.body && <p>{toast.body}</p>}
      </Alert>
    </div>
  ) : null;
}
