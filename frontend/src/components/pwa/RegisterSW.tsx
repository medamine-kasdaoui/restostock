"use client";

import { useEffect } from "react";

/**
 * Enregistre le Service Worker (public/sw.js), comme dans le workshop.
 * Difference : en developpement il est desactive par defaut, car Next.js
 * regenere ses fichiers a chaque modification et un cache les rendrait perimes.
 * Pour tester la PWA : npm run build && npm start (ou NEXT_PUBLIC_ENABLE_SW=true).
 */
export function RegisterSW() {
  useEffect(() => {
    const enabled = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_ENABLE_SW === "true";
    if (!("serviceWorker" in navigator)) return;
    if (!enabled) {
      // Un Service Worker reste d'un "npm start" precedent servirait d'anciens
      // fichiers /_next/static en developpement (Cache First) : on le retire.
      void navigator.serviceWorker.getRegistrations().then(async (registrations) => {
        // Le service worker des notifications push (Firebase) n'est pas un cache : on le garde.
        const stale = registrations.filter((r) => ![r.active, r.waiting, r.installing].some((w) => w?.scriptURL.includes("firebase-messaging-sw")));
        if (!stale.length) return;
        await Promise.all(stale.map((r) => r.unregister()));
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k.startsWith("restostock-")).map((k) => caches.delete(k)));
        window.location.reload();
      });
      return;
    }
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((err) => {
      console.error("Enregistrement du Service Worker impossible :", err);
    });
  }, []);
  return null;
}
