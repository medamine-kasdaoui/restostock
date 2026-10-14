"use client";

import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/States";

/**
 * Erreur pendant l'affichage d'une page (fichier error.tsx). Doit etre un
 * composant client. En production, Next masque le detail technique de l'erreur :
 * on affiche donc un message general, adapte si le reseau est coupe.
 */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const online = useOnlineStatus();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Impossible d&apos;afficher cette page</h1>
      <Alert tone="error">
        {online
          ? "Le serveur n'a pas pu fournir les données. Vérifiez que le backend est démarré, puis réessayez."
          : "Vous êtes hors ligne. Cette page affiche des données administratives qui nécessitent une connexion."}
      </Alert>
      <Button onClick={reset}>Réessayer</Button>
    </div>
  );
}
