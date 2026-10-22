import type { Metadata } from "next";
import { MovementForm } from "@/components/stock/MovementForm";
import { StockNav } from "@/components/stock/StockNav";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";
import { MOVEMENT_TYPE_LABELS, type MovementType } from "@/lib/stock";

export const metadata: Metadata = { title: "Nouveau mouvement" };

const TYPES: string[] = ["ENTRY", "EXIT", "LOSS", "CORRECTION"];

export default async function NewMovementPage({ searchParams }: PageProps<"/stock/mouvements/nouveau">) {
  const me = await requireMe();
  // stock.adjust = minimum commun ; une ENTREE exige en outre stock.manage
  // (verifie par le serveur au moment de l'envoi).
  if (!can(me.user, Permission.STOCK_ADJUST)) {
    return (
      <>
        <PageHeader title="Nouveau mouvement" />
        <StockNav />
        <Forbidden message="La saisie de mouvements nécessite le droit d'ajuster le stock." />
      </>
    );
  }

  const sp = await searchParams;
  const ingredientId = typeof sp.ingredientId === "string" ? sp.ingredientId : undefined;
  const rawType = typeof sp.type === "string" ? sp.type : undefined;
  const initialType = rawType && TYPES.includes(rawType) ? (rawType as MovementType) : undefined;

  // L'utilisateur sans stock.manage ne peut pas creer d'entree : on part sur une sortie.
  const canManage = can(me.user, Permission.STOCK_MANAGE);
  const type = canManage ? initialType : initialType === "ENTRY" ? undefined : initialType;

  return (
    <>
      <PageHeader
        title="Nouveau mouvement"
        description={
          type
            ? `Type préréglé : ${MOVEMENT_TYPE_LABELS[type]}.`
            : "Entrée, sortie, perte ou correction de stock."
        }
      />
      <StockNav />
      <MovementForm initialIngredientId={ingredientId} initialType={type} />
    </>
  );
}
