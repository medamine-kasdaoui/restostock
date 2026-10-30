/** Efface les pages/API privées conservées pour la consultation hors ligne. */
export async function clearPrivateOfflineCache(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    // `ready` ne se resout JAMAIS tant qu'aucun Service Worker n'est enregistre (cas de `npm run dev`) :
    // sans ce delai, la deconnexion restait bloquee sur le chargement.
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1000)),
    ]);
    if (!registration) return;
    const worker = navigator.serviceWorker.controller ?? registration.active;
    if (!worker) return;

    await new Promise<void>((resolve) => {
      const channel = new MessageChannel();
      const timeout = window.setTimeout(() => {
        channel.port1.close();
        resolve();
      }, 1500);
      channel.port1.onmessage = () => {
        window.clearTimeout(timeout);
        channel.port1.close();
        resolve();
      };
      worker.postMessage({ type: "CLEAR_PRIVATE_OFFLINE_CACHE" }, [channel.port2]);
    });
  } catch {
    // La navigation reste prioritaire si le navigateur ne prend pas en charge le SW.
  }
}
