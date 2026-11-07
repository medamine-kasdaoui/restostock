import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { AuthCard } from "@/components/shell/AuthCard";
import { safeNextPath } from "@/lib/safe-next-path";

export const metadata: Metadata = { title: "Mot de passe oublié", robots: { index: false, follow: false } };

/**
 * Demande de lien de reinitialisation.
 * - `scope=client` : le lien vient de l'espace client -> retour vers /client/connexion ;
 * - `next` : chemin valide a restituer apres la connexion (meme contrat que /connexion).
 */
export default async function ForgotPasswordPage({ searchParams }: PageProps<"/mot-de-passe-oublie">) {
  const params = await searchParams;
  const scope = params.scope === "client" ? "client" : "staff";
  const next = safeNextPath(params.next, scope === "client" ? "/client" : "/accueil");
  return (
    <AuthCard title="Mot de passe oublié ?" subtitle="Recevez un lien personnel pour choisir un nouveau mot de passe.">
      <ForgotPasswordForm scope={scope} next={next} />
    </AuthCard>
  );
}
