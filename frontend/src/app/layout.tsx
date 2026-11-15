import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { OfflineBanner } from "@/components/pwa/OfflineBanner";
import { RegisterSW } from "@/components/pwa/RegisterSW";
import "./globals.css";

// Police Inter dans le projet : le site demarre meme si Google Fonts est injoignable.
const inter = localFont({ src: "./fonts/inter-latin.woff2", variable: "--font-inter", weight: "100 900", display: "swap" });

export const metadata: Metadata = {
  title: { default: "RestoStock AI", template: "%s · RestoStock AI" },
  description: "Gérez le stock, les recettes, les commandes et les finances de votre restaurant avec RestoStock AI.",
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: "/icons/apple-touch-icon.png",
  },
  // iOS : "Ajouter a l'ecran d'accueil" ouvre l'app EN PLEIN ECRAN, sans la
  // barre Safari (sinon, ca n'a pas l'air d'une application mobile).
  appleWebApp: {
    capable: true,
    title: "RestoStock",
    statusBarStyle: "default",
  },
};

// Next 16 : theme-color se declare dans "viewport" (et non plus dans <head> comme dans le workshop).
export const viewport: Viewport = {
  themeColor: "#0f766e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/**
 * Layout racine : volontairement SANS lecture de session, pour rester statique.
 * C'est la partie fixe de l'App Shell que le Service Worker peut servir hors ligne
 * (via la page /hors-ligne). Les pages connectees ajoutent leur propre layout.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${inter.variable} h-full`}>
      <body className="min-h-full">
        <OfflineBanner />
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
