import type { Metadata } from "next";
import { Card, CardTitle } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";

export const metadata: Metadata = { title: "Accueil" };

/**
 * Accueil des profils sans tableau de bord administratif (chef, caissier,
 * livreur, fournisseur). Les modules des coequipiers viendront s'ajouter au menu.
 */
export default async function HomePage() {
  const me = await requireMe();
  return (
    <>
      <PageHeader
        title={`Bonjour ${me.user.firstName}`}
        description={`${me.user.roleLabel} · ${me.user.organizationName ?? ""}`}
      />
      <Card>
        <CardTitle>Votre espace</CardTitle>
        <p className="text-sm text-slate-700">
          Les écrans de votre métier (cuisine, caisse, livraisons, catalogue fournisseur…) sont développés par les autres
          modules de RestoStock AI et apparaîtront dans le menu dès qu&apos;ils seront disponibles.
        </p>
        <p className="mt-3 text-sm text-slate-700">
          Vous pouvez dès maintenant gérer votre mot de passe depuis <strong>Mon compte</strong>.
        </p>
      </Card>
    </>
  );
}
