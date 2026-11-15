import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OrganizationPicker } from "@/components/forms/OrganizationPicker";
import { AuthCard } from "@/components/shell/AuthCard";
import { LogoutButton } from "@/components/shell/LogoutButton";
import { getMe, homeFor } from "@/lib/api-server";

export const metadata: Metadata = { title: "Choisir une organisation" };

/** Le cahier exige un "contexte actif explicite" quand une personne a plusieurs organisations. */
export default async function ChooseOrganizationPage() {
  const me = await getMe();
  if (!me) redirect("/connexion");
  if (me.user.mustChangePassword) redirect("/mot-de-passe");
  if (me.memberships.length <= 1 && !me.needsOrganizationChoice) redirect(homeFor(me));

  return (
    <AuthCard title="Choisir une organisation" subtitle="Vous avez accès à plusieurs organisations. Dans laquelle travaillez-vous ?">
      <OrganizationPicker memberships={me.memberships} current={me.user.membershipId} />
      <div className="mt-6 border-t border-slate-200 pt-4">
        <LogoutButton />
      </div>
    </AuthCard>
  );
}
