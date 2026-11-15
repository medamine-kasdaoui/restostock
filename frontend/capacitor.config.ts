import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Coque Android de RestoStock : l'application affiche le site (Next.js) dans une vue native
 * et recoit les notifications Firebase en natif (meme appli fermee).
 *
 * Adresse du site (CAP_SERVER_URL) :
 *  - par defaut http://localhost:3000, atteint depuis le telephone par `adb reverse tcp:3000 tcp:3000` ;
 *  - sans cable : l'adresse du Mac sur le Wi-Fi, ex. CAP_SERVER_URL=http://192.168.1.20:3000
 *    (a ajouter aussi dans DEV_ALLOWED_ORIGINS du .env.local) ;
 *  - en production : l'adresse HTTPS publique du site.
 */
const url = process.env.CAP_SERVER_URL?.trim() || "http://localhost:3000";

const config: CapacitorConfig = {
  appId: "tn.restostock.app",
  appName: "RestoStock",
  webDir: "capacitor-www",
  server: { url, cleartext: url.startsWith("http://") },
};

export default config;
