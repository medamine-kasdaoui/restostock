/*
 * Service Worker de RestoStock AI — module administration.
 *
 * Strategies de cache (chapitre 3 du cours) :
 *  - /api/auth/*               -> Network Only : sessions et identité jamais en cache.
 *  - autres GET privés        -> Network First, cache local limité à 12 h.
 *  - menu public              -> Network First : dernier menu public disponible hors ligne.
 *  - pages privées et données RSC -> Network First, consultation hors ligne en lecture seule.
 *  - /_next/static/*, icones -> Cache First : fichiers dont le nom change a chaque version,
 *                               donc une copie en cache n'est jamais perimee.
 *  - manifest, favicon       -> Stale-While-Revalidate : reponse immediate, mise a jour en fond.
 */
// v5 : purge les fichiers /_next/static d'anciennes versions restes en cache
// (en developpement, leurs noms ne changent pas d'une modification a l'autre).
const VERSION = "v5";
const STATIC_CACHE = `restostock-static-${VERSION}`;
const SHELL_CACHE = `restostock-shell-${VERSION}`;
const PUBLIC_MENU_CACHE = `restostock-public-menu-${VERSION}`;
const PRIVATE_CACHE = `restostock-private-${VERSION}`;
const PRIVATE_META_CACHE = `restostock-private-meta-${VERSION}`;
const PRIVATE_CACHE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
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
      .then((keys) => Promise.all(keys.filter((k) => ![STATIC_CACHE, SHELL_CACHE, PUBLIC_MENU_CACHE, PRIVATE_CACHE, PRIVATE_META_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "CLEAR_PRIVATE_OFFLINE_CACHE") {
    event.waitUntil(Promise.all([caches.delete(PRIVATE_CACHE), caches.delete(PRIVATE_META_CACHE)]).then(() => {
      event.ports[0]?.postMessage({ cleared: true });
    }));
    return;
  }
  if (event.data?.type !== "CACHE_PUBLIC_MENU_PAGE" || typeof event.data.path !== "string") return;
  const url = new URL(event.data.path, self.location.origin);
  if (url.origin !== self.location.origin || !/^\/m\/[^/]+$/.test(url.pathname)) return;
  event.waitUntil((async () => {
    try {
      const response = await fetch(url, { headers: { Accept: "text/html" } });
      if (response.ok) await (await caches.open(PUBLIC_MENU_CACHE)).put(url.href, response.clone());
    } catch {
      // La page n'est conservée qu'après une réponse réseau publique valide.
    }
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return; // POST/PUT... : toujours le reseau, jamais de cache.

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Menu public : la réponse ne contient pas de données de compte.
  if (url.pathname.startsWith("/api/")) {
    if (request.method === "GET" && /^\/api\/public\/menus\/[^/]+$/.test(url.pathname)) {
      event.respondWith(networkFirst(request, PUBLIC_MENU_CACHE));
    } else if (request.method === "GET" && !url.pathname.startsWith("/api/auth/") && !url.pathname.startsWith("/api/public/")
      // Inscriptions et leurs e-mails (apercu dechiffre en mode demo) : jamais de copie locale.
      && !url.pathname.startsWith("/api/registration")) {
      event.respondWith(networkFirst(request, PRIVATE_CACHE, false, true));
    }
    return; // mutations et routes d'identité restent réseau uniquement.
  }

  const isPrivatePage = /^\/(accueil|stock|production|commandes|marketplace|finance|personnel|compte|admin)(?:\/|$)/.test(url.pathname);
  // Les fragments RSC servent la navigation de Next.js ; seules les routes protégées sont mis en cache.
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) {
    if (isPrivatePage) event.respondWith(networkFirst(request, PRIVATE_CACHE, false, true));
    return;
  }

  if (request.mode === "navigate") {
    if (/^\/m\/[^/]+$/.test(url.pathname)) {
      event.respondWith(networkFirst(request, PUBLIC_MENU_CACHE, true));
    } else if (isPrivatePage) {
      event.respondWith(networkFirst(request, PRIVATE_CACHE, true, true));
    } else {
      event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    }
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

function privateMetadataRequest(request) {
  const metadataUrl = new URL("/__restostock_private_cache_metadata", self.location.origin);
  metadataUrl.searchParams.set("request", privateCacheRequest(request).url);
  return new Request(metadataUrl.href);
}

function privateCacheRequest(request) {
  const url = new URL(request.url);
  url.searchParams.delete("_rsc"); // paramètre Next variable ; l'URL fonctionnelle reste inchangée.
  return new Request(url.href, { method: "GET", headers: request.headers, credentials: "same-origin" });
}

async function matchPrivate(request) {
  const cache = await caches.open(PRIVATE_CACHE);
  const metaCache = await caches.open(PRIVATE_META_CACHE);
  const cacheKey = privateCacheRequest(request);
  const cached = await cache.match(cacheKey);
  if (!cached) return null;
  const meta = await metaCache.match(privateMetadataRequest(request));
  const savedAt = Number(await meta?.text());
  if (!Number.isFinite(savedAt) || Date.now() - savedAt > PRIVATE_CACHE_MAX_AGE_MS) {
    await Promise.all([cache.delete(cacheKey), metaCache.delete(privateMetadataRequest(request))]);
    return null;
  }
  return cached;
}

async function networkFirst(request, cacheName, useOfflinePage = false, isPrivate = false) {
  const cache = await caches.open(cacheName);
  const readCached = () => isPrivate ? matchPrivate(request) : cache.match(request);
  try {
    const response = await fetch(request);
    if (response.ok) {
      if (isPrivate) {
        const url = new URL(request.url);
        const responseUrl = new URL(response.url || request.url);
        if (responseUrl.pathname !== url.pathname) {
          await Promise.all([caches.delete(PRIVATE_CACHE), caches.delete(PRIVATE_META_CACHE)]);
          return response;
        }
        const expectedType = url.pathname.startsWith("/api/")
          ? "application/json"
          : request.headers.get("RSC") === "1" || url.searchParams.has("_rsc") ? "text/x-component" : "text/html";
        const contentType = response.headers.get("content-type") ?? "";
        const sameRoute = url.pathname.startsWith("/api/")
          ? responseUrl.pathname === url.pathname
          : responseUrl.pathname === url.pathname;
        if (sameRoute && contentType.includes(expectedType)) {
          try {
            await cache.put(privateCacheRequest(request), response.clone());
            const metaCache = await caches.open(PRIVATE_META_CACHE);
            await metaCache.put(privateMetadataRequest(request), new Response(String(Date.now())));
          } catch { /* stockage indisponible ou quota atteint */ }
        }
      } else {
        try { await cache.put(request, response.clone()); } catch { /* stockage indisponible ou quota atteint */ }
      }
      return response;
    }
    if (response.status >= 500) {
      const cached = await readCached();
      if (cached) return cached;
      if (useOfflinePage) return (await caches.match(OFFLINE_URL)) ?? response;
    }
    return response;
  } catch {
    const cached = await readCached();
    if (cached) return cached;
    if (useOfflinePage) return (await caches.match(OFFLINE_URL)) ?? Response.error();
    return new Response(JSON.stringify({ code: "OFFLINE", message: "Menu indisponible hors ligne sur cet appareil." }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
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
