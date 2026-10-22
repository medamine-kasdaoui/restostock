import type { Metadata } from "next";
import { ReceptionForm } from "@/components/stock/ReceptionForm";
import { StockNav } from "@/components/stock/StockNav";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Réceptionner un lot" };

export default async function NewLotPage({ searchParams }: PageProps<"/stock/lots/nouvelle">) {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_MANAGE)) {
    return (
      <>
        <PageHeader title="Réceptionner un lot" />
        <StockNav />
        <Forbidden message="La réception de lots nécessite le droit de gérer le stock." />
      </>
    );
  }

  const sp = await searchParams;
  const ingredientId = typeof sp.ingredientId === "string" ? sp.ingredientId : undefined;

  return (
    <>
      <PageHeader
        title="Réceptionner un lot"
        description="Le lot et son mouvement d'entrée sont créés ensemble, dans la même transaction."
      />
      <StockNav />
      <ReceptionForm initialIngredientId={ingredientId} />
    </>
  );
}
