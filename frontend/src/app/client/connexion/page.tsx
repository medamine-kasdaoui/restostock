import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ClientLoginForm } from "@/components/client/ClientLoginForm";
import { AuthCard } from "@/components/shell/AuthCard";
import { Alert } from "@/components/ui/States";
import { getMe } from "@/lib/api-server";
import { safeNextPath } from "@/lib/safe-next-path";

export const metadata: Metadata = { title: "Connexion client" };

/**
 * Connexion de l'espace client. Hors du groupe "(espace)" : cette page est
 * accessible SANS session (sinon elle se redirigerait vers elle-meme).
 */
export default async function ClientLoginPage({ searchParams }: PageProps<"/client/connexion">) {
  const params = await searchParams;
  // Deja connecte : inutile de revoir le formulaire.
  const me = await getMe();
  if (me?.user.accountType === "CLIENT") redirect(safeNextPath(params.next, "/client"));
  // Un compte d'equipe n'a rien a faire ici : retour dans son propre espace.
  if (me) redirect(me.needsOrganizationChoice ? "/choisir-organisation" : "/accueil");

  const next = safeNextPath(params.next, "/client");
  const registered = params.inscrit === "1";

  return (
    <AuthCard title="Connexion" subtitle="Accédez à vos commandes et à vos réservations.">
      <div className="space-y-4">
        {registered && <Alert tone="success">Votre compte est créé. Connectez-vous pour continuer.</Alert>}
        {params.expire && <Alert tone="warning">Votre session a expiré. Veuillez vous reconnecter.</Alert>}
        {params.deconnecte && <Alert tone="success">Vous êtes déconnecté.</Alert>}
        <ClientLoginForm next={next} />
        <p className="border-t border-slate-200 pt-4 text-center text-sm text-slate-600">
          Pas encore de compte ?{" "}
          <Link
            href={`/client/inscription${next !== "/client" ? `?next=${encodeURIComponent(next)}` : ""}`}
            className="font-semibold text-brand-700 hover:underline"
          >
            Créer un compte
          </Link>
        </p>
        <p className="text-center text-xs text-slate-500">
          <Link href="/" className="hover:text-slate-700 hover:underline">
            Retour au site
          </Link>
        </p>
      </div>
    </AuthCard>
  );
}
