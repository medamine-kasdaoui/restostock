import type { Metadata } from "next";
import { Logo } from "@/components/shell/Logo";
import { buttonClass } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Hors ligne" };

/**
 * Page de secours mise en cache par le Service Worker. Elle est STATIQUE
 * (aucune donnee utilisateur) pour pouvoir etre stockee sans risque sur l'appareil.
 */
export default function OfflinePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 text-center">
      <Logo />
      <div className="max-w-md space-y-2">
        <h1 className="text-xl font-bold">Connexion internet requise</h1>
        <p className="text-slate-600">
          Cette page n&apos;a pas encore été consultée sur cet appareil, ou sa copie hors ligne a expiré. Les écrans déjà
          ouverts récemment restent disponibles en lecture seule pendant 12 heures.
        </p>
        <p className="text-slate-600">Les opérations compatibles déjà préparées restent dans la file locale et seront synchronisées après reconnexion. La connexion au compte nécessite le réseau.</p>
        <p className="text-slate-600">Vérifiez votre réseau, puis réessayez.</p>
      </div>
      {/* Lien classique (pas next/link) : rechargement complet, qui repasse par le reseau. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- rechargement complet voulu */}
      <a href="/" className={buttonClass("primary")}>
        Réessayer
      </a>
    </main>
  );
}
