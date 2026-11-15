import type { Metadata } from "next";
import { IngredientForm } from "@/components/stock/IngredientForm";
import { StockNav } from "@/components/stock/StockNav";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { apiGet, requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";
import type { CategoryView } from "@/lib/stock";
import type { Page } from "@/lib/types";

export const metadata: Metadata = { title: "Nouvel ingrédient" };

export default async function NewIngredientPage() {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_MANAGE)) return <Forbidden message="La création d'ingrédients nécessite le droit de gérer le stock." />;

  const categories = await apiGet<Page<CategoryView>>("/stock/categories?pageSize=50");

  return (
    <>
      <PageHeader title="Nouvel ingrédient" description="Identité, unité de base et seuils d'alerte." />
      <StockNav />
      <IngredientForm categories={(categories?.items ?? []).filter((c) => c.active)} basePath="/stock/ingredients" />
    </>
  );
}
