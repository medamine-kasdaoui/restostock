import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ChangePasswordForm } from "@/components/forms/ChangePasswordForm";
import { AuthCard } from "@/components/shell/AuthCard";
import { LogoutButton } from "@/components/shell/LogoutButton";
import { getMe } from "@/lib/api-server";

export const metadata: Metadata = { title: "Nouveau mot de passe" };

/**
 * Changement obligatoire du mot de passe provisoire. Le blocage reel est
 * cote serveur (SessionGuard) : cette page n'est que le chemin pour en sortir.
 */
export default async function ForcedPasswordPage() {
  const me = await getMe();
  if (!me) redirect("/connexion");
  if (!me.user.mustChangePassword) redirect("/compte");

  return (
    <AuthCard
      title="Choisissez votre mot de passe"
      subtitle="Votre compte a été créé avec un mot de passe provisoire. Remplacez-le par un mot de passe personnel que vous seul connaissez."
    >
      <ChangePasswordForm forced />
      <div className="mt-6 border-t border-slate-200 pt-4">
        <LogoutButton />
      </div>
    </AuthCard>
  );
}
