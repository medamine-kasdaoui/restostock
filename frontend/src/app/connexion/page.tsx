import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/forms/LoginForm";
import { MetaMaskLogin } from "@/components/auth/MetaMaskLogin";
import { AuthCard } from "@/components/shell/AuthCard";
import { Alert } from "@/components/ui/States";
import { getMe, homeFor } from "@/lib/api-server";

export const metadata: Metadata = { title: "Connexion" };

export default async function LoginPage({ searchParams }: PageProps<"/connexion">) {
  // Deja connecte : inutile de revoir le formulaire.
  const me = await getMe();
  if (me) redirect(homeFor(me));

  // Next 16 : searchParams est une Promise (dans le workshop, c'etait un objet direct).
  const { expire, deconnecte } = await searchParams;
  return (
    <AuthCard title="Connexion" subtitle="Espace de gestion du restaurant et des fournisseurs.">
      <div className="space-y-4">
        {expire && <Alert tone="warning">Votre session a expiré. Veuillez vous reconnecter.</Alert>}
        {deconnecte && <Alert tone="success">Vous êtes déconnecté.</Alert>}
        <LoginForm />
        <MetaMaskLogin />
        <p className="border-t border-slate-200 pt-4 text-center text-sm text-slate-600">
          Vous êtes restaurateur ou fournisseur ?{" "}
          <Link href="/inscription" className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline">
            Créer mon espace
          </Link>
        </p>
      </div>
    </AuthCard>
  );
}
