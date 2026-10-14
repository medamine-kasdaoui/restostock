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
    if (!enabled || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((err) => {
      console.error("Enregistrement du Service Worker impossible :", err);
    });
  }, []);
  return null;
}
