import type { MetadataRoute } from "next";

/**
 * Web App Manifest. Le workshop utilise un fichier public/manifest.webmanifest ;
 * Next.js 16 propose aussi app/manifest.ts (meme contenu, mais verifie par
 * TypeScript). Next le sert automatiquement a l'adresse /manifest.webmanifest.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "RestoStock AI — Gestion de restaurant",
    short_name: "RestoStock",
    description: "Gérez le stock, les recettes, les commandes et les finances de votre restaurant.",
    lang: "fr",
    start_url: "/accueil",
    scope: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0f766e",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
