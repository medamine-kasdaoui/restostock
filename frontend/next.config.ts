import type { NextConfig } from "next";

// Adresse du backend (API Next.js, port 4200), lue cote serveur uniquement (jamais envoyee au navigateur).
const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4200";

const nextConfig: NextConfig = {
  // Desactive volontairement : avec Cache Components, chaque lecture de session
  // doit etre isolee dans un <Suspense>. Sans lui, une page qui lit le cookie
  // est simplement recalculee a chaque requete, ce qui est le comportement
  // attendu pour des pages d'administration (jamais de donnees en cache).
  cacheComponents: false,
  allowedDevOrigins: (process.env.DEV_ALLOWED_ORIGINS ?? "").split(",").map(host => host.trim()).filter(Boolean),
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
  logging: { incomingRequests: { ignore: [/\/paiement-demo\//, /\/api\/public\/demo-payments\//, /\/reinitialiser-mot-de-passe\//, /\/api\/public\/password-resets\//] } },

  // Le navigateur appelle /api/... sur Next.js, qui relaie vers le backend Next.js.
  // Avantage : meme origine, donc cookie de session httpOnly sans CORS.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${BACKEND_URL}/api/:path*` }];
  },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      ...["/reinitialiser-mot-de-passe/:token", "/paiement-demo/:token", "/admin/inscriptions"].map(source => ({
        source,
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      })),
      {
        // Service worker des notifications push : meme regle que sw.js (jamais mis en cache).
        source: "/firebase-messaging-sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
      {
        // Le Service Worker ne doit jamais etre mis en cache par le navigateur,
        // sinon une correction mettrait des jours a arriver chez les utilisateurs.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
