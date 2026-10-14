/*
 * Service Worker de RestoStock AI — module administration.
 *
 * Strategies de cache (chapitre 3 du cours) :
 *  - /api/*                  -> Network Only : jamais en cache (sessions, comptes, journal).
 *  - pages HTML (navigation) -> Network Only, avec repli sur /hors-ligne si le reseau manque.
 *                               Les pages d'administration contiennent des donnees personnelles :
 *                               on ne les stocke pas sur l'appareil.
 *  - donnees RSC de Next.js  -> Network Only (meme raison).
 *  - /_next/static/*, icones -> Cache First : fichiers dont le nom change a chaque version,
 *                               donc une copie en cache n'est jamais perimee.
 *  - manifest, favicon       -> Stale-While-Revalidate : reponse immediate, mise a jour en fond.
 */
const VERSION = "v1";
const STATIC_CACHE = `restostock-static-${VERSION}`;
const SHELL_CACHE = `restostock-shell-${VERSION}`;
const OFFLINE_URL = "/hors-ligne";

const PRECACHE = [OFFLINE_URL, "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  // Supprime les caches des versions precedentes.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![STATIC_CACHE, SHELL_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return; // POST/PUT... : toujours le reseau, jamais de cache.

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 1. API et donnees de navigation React : Network Only (on laisse le navigateur faire).
  if (url.pathname.startsWith("/api/")) return;
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;

  // 2. Pages : reseau, sinon page "hors ligne".
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // 3. Fichiers statiques versionnes : Cache First.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  // 4. Manifest et favicon : Stale-While-Revalidate.
  if (url.pathname === "/manifest.webmanifest" || url.pathname === "/favicon.ico") {
    event.respondWith(staleWhileRevalidate(request));
  }
});

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(STATIC_CACHE)).put(request, response.clone());
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}
