import type { MetadataRoute } from "next";

/**
 * Web App Manifest. Le workshop utilise un fichier public/manifest.webmanifest ;
 * Next.js 16 propose aussi app/manifest.ts (meme contenu, mais verifie par
 * TypeScript). Next le sert automatiquement a l'adresse /manifest.webmanifest.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RestoStock AI — Administration",
    short_name: "RestoStock",
    description: "Comptes, rôles, historique et paramètres du restaurant.",
    lang: "fr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f8fafc",
    theme_color: "#0f766e",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
