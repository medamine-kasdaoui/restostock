import type { Metadata } from "next";
import { LinkButton } from "@/components/ui/Button";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { ScanUploadForm } from "@/components/stock/ScanUploadForm";
import { StockNav } from "@/components/stock/StockNav";
import { requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Nouveau scan" };

/** Depose d'un document : exige stock.adjust (le backend re-verifie a chaque appel). */
export default async function NewScanPage() {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_ADJUST)) {
    return <Forbidden message="Le téléversement de documents nécessite le droit d'ajuster le stock." />;
  }

  return (
    <>
      <PageHeader
        title="Nouveau scan"
        description="Photographiez une facture ou un bon de livraison. Les lignes seront à confirmer avant toute entrée en stock."
        actions={
          <LinkButton href="/stock/scans" variant="secondary">
            Retour à la liste
          </LinkButton>
        }
      />
      <StockNav />
      <ScanUploadForm />
    </>
  );
}
