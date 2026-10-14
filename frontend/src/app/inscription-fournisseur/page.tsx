import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SupplierRegistrationForm } from "@/components/forms/SupplierRegistrationForm";
import { AuthCard } from "@/components/shell/AuthCard";
import { getMe, homeFor } from "@/lib/api-server";

export const metadata: Metadata = { title: "Devenir fournisseur" };

/** Page publique (sans connexion) : inscription d'un fournisseur, validee ensuite par l'admin. */
export default async function SupplierRegistrationPage() {
  const me = await getMe();
  if (me) redirect(homeFor(me));
  return (
    <AuthCard
      wide
      title="Devenir fournisseur"
      subtitle="Publiez vos produits et recevez les commandes des restaurants partenaires de RestoStock."
    >
      <SupplierRegistrationForm />
    </AuthCard>
  );
}
