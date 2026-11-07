/*
 * Service worker des notifications push (Firebase Cloud Messaging).
 * Il est separe de sw.js (cache hors ligne) : portee propre, aucun risque de conflit.
 * Les messages sont de type « data » : c'est ce fichier qui affiche la notification,
 * donc une seule notification, meme si l'onglet est ferme.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    const payload = event.data ? event.data.json() : {};
    data = payload.data || payload || {};
  } catch (e) {
    data = {};
  }
  const url = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/accueil";
  event.waitUntil(
    self.registration.showNotification(data.title || "RestoStock AI", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: url,
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/accueil", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const open = clients.find((c) => c.url.startsWith(self.location.origin));
      if (open) return open.navigate(target).then((c) => c && c.focus());
      return self.clients.openWindow(target);
    }),
  );
});
