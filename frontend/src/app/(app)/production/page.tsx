import type { Metadata } from "next";
import { ProductionWorkspace } from "@/components/production/ProductionWorkspace";
import { Forbidden } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";
import { canAny } from "@/lib/permissions";
import { moduleById } from "@/lib/modules";
import { apiGet } from "@/lib/api-server";
import type { ProductionInitialData, ProductionMovement, ProductionRecipe, ProductionStock } from "@/components/production/ProductionWorkspace";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Production et recettes" };

export default async function Page() {
  const me = await requireMe();
  const mod = moduleById("production");
  if (!canAny(me.user, mod.anyOf)) return <Forbidden />;
  const [stock, recipes] = await Promise.all([
    apiGet<{ items: ProductionStock[]; recentMovements: ProductionMovement[] }>("/production/stock"),
    apiGet<{ items: ProductionRecipe[] }>("/production/recipes"),
  ]);
  if (!stock || !recipes) notFound();
  const initial: ProductionInitialData = { stocks: stock.items, recipes: recipes.items, movements: stock.recentMovements };
  return <ProductionWorkspace permissions={me.user.permissions} role={me.user.role} initial={initial} />;
}
