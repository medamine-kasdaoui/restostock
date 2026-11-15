import type { Metadata } from "next";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { CategoriesManager } from "@/components/stock/CategoriesManager";
import { StockNav } from "@/components/stock/StockNav";
import { apiGet, requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";
import type { CategoryView } from "@/lib/stock";
import type { Page } from "@/lib/types";

export const metadata: Metadata = { title: "Catégories d'ingrédients" };

export default async function CategoriesPage() {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_READ)) return <Forbidden />;

  const data = await apiGet<Page<CategoryView>>("/stock/categories?pageSize=50");
  if (!data) return <Forbidden />;

  return (
    <>
      <PageHeader
        title="Catégories"
        description="Classement des ingrédients (légumes, viandes, boissons…). L'archivage garde l'historique."
      />
      <StockNav />
      <CategoriesManager categories={data.items} canManage={can(me.user, Permission.STOCK_MANAGE)} />
    </>
  );
}
