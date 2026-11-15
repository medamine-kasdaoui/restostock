"use client";

import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

/**
 * Hook personnalise : vrai si le navigateur a acces au reseau.
 * useSyncExternalStore s'abonne aux evenements "online"/"offline" du navigateur
 * et re-affiche le composant a chaque changement. Cote serveur, on suppose "en ligne".
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}
