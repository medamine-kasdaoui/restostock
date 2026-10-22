import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button, LinkButton } from "@/components/ui/Button";
import { inputClass } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, Forbidden, PageHeader } from "@/components/ui/States";
import { StockNav } from "@/components/stock/StockNav";
import { apiGet, requireMe } from "@/lib/api-server";
import { param, pageParam, toQuery } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import { BASE_UNIT_LABELS, type BaseUnit, type CategoryView, type IngredientView } from "@/lib/stock";
import type { Page } from "@/lib/types";

export const metadata: Metadata = { title: "Ingrédients" };

export default async function IngredientsPage({ searchParams }: PageProps<"/stock/ingredients">) {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_READ)) return <Forbidden />;

  const sp = await searchParams;
  const filters = {
    search: param(sp.search),
    categoryId: param(sp.categoryId),
    active: param(sp.active),
    lowStock: param(sp.lowStock),
  };
  const page = pageParam(sp.page);

  const [data, categories] = await Promise.all([
    apiGet<Page<IngredientView>>(`/stock/ingredients${toQuery({ ...filters, page, pageSize: 20 })}`),
    apiGet<Page<CategoryView>>("/stock/categories?pageSize=50"),
  ]);
  if (!data) return <Forbidden />;

  const canManage = can(me.user, Permission.STOCK_MANAGE);
  const filtered = filters.search || filters.categoryId || filters.active || filters.lowStock;

  return (
    <>
      <PageHeader
        title="Ingrédients"
        description="Matières premières du restaurant, unités de base et seuils d'alerte."
        actions={
          canManage && (
            <LinkButton href="/stock/ingredients/nouveau">
              <Icon name="plus" className="h-4 w-4" /> Nouvel ingrédient
            </LinkButton>
          )
        }
      />
      <StockNav />

      <Form action="/stock/ingredients" className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto_auto]">
        <label className="sr-only" htmlFor="search">Rechercher</label>
        <input id="search" name="search" defaultValue={filters.search ?? ""} placeholder="Nom de l'ingrédient…" className={inputClass} />
        <label className="sr-only" htmlFor="categoryId">Catégorie</label>
        <select id="categoryId" name="categoryId" defaultValue={filters.categoryId ?? ""} className={inputClass}>
          <option value="">Toutes les catégories</option>
          {(categories?.items ?? []).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="active">État</label>
        <select id="active" name="active" defaultValue={filters.active ?? ""} className={inputClass}>
          <option value="">Tous les états</option>
          <option value="true">Actifs</option>
          <option value="false">Archivés</option>
        </select>
        <label className="sr-only" htmlFor="lowStock">Seuil</label>
        <select id="lowStock" name="lowStock" defaultValue={filters.lowStock ?? ""} className={inputClass}>
          <option value="">Tous les stocks</option>
          <option value="true">Sous le seuil</option>
        </select>
        <Button type="submit" variant="secondary">
          <Icon name="search" className="h-4 w-4" /> Filtrer
        </Button>
      </Form>

      {data.items.length === 0 ? (
        filtered ? (
          <EmptyState
            title="Aucun ingrédient ne correspond"
            action={<LinkButton href="/stock/ingredients" variant="secondary">Effacer les filtres</LinkButton>}
          />
        ) : (
          <EmptyState
            title="Aucun ingrédient pour le moment"
            description="Créez vos premiers ingrédients pour suivre les stocks, les lots et les alertes."
            action={canManage && <LinkButton href="/stock/ingredients/nouveau">Créer un ingrédient</LinkButton>}
          />
        )
      ) : (
        <>
          {/* Telephone : cartes empilees. Ordinateur (md:) : tableau. */}
          <ul className="space-y-2 md:hidden">
            {data.items.map((i) => (
              <li key={i.id}>
                <Link href={`/stock/ingredients/${i.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 active:bg-slate-50">
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold">{i.name}</span>
                    {i.belowMinStock ? <Badge tone="danger">Sous le seuil</Badge> : !i.active ? <Badge tone="neutral">Archivé</Badge> : <Badge tone="success">Actif</Badge>}
                  </span>
                  <span className="mt-1 flex items-baseline gap-2 text-sm text-slate-600">
                    <span className="font-semibold text-slate-900">{i.stock}</span>
                    {BASE_UNIT_LABELS[i.baseUnit as BaseUnit]}
                    {i.categoryName && <span className="truncate">· {i.categoryName}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Ingrédient</th>
                  <th scope="col" className="px-4 py-3 font-medium">Catégorie</th>
                  <th scope="col" className="px-4 py-3 font-medium">Stock</th>
                  <th scope="col" className="px-4 py-3 font-medium">Seuil</th>
                  <th scope="col" className="px-4 py-3 font-medium">Lots</th>
                  <th scope="col" className="px-4 py-3 font-medium">État</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link href={`/stock/ingredients/${i.id}`} className="font-medium text-brand-800 hover:underline">
                        {i.name}
                      </Link>
                      {i.location && <span className="ml-2 text-xs text-slate-500">{i.location}</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{i.categoryName ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className="font-semibold">{i.stock}</span>{" "}
                      <span className="text-slate-600">{BASE_UNIT_LABELS[i.baseUnit as BaseUnit]}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {i.minStock} {BASE_UNIT_LABELS[i.baseUnit as BaseUnit]}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{i.lotsCount}</td>
                    <td className="px-4 py-3">
                      {i.belowMinStock ? (
                        <Badge tone="danger">Sous le seuil</Badge>
                      ) : !i.active ? (
                        <Badge tone="neutral">Archivé</Badge>
                      ) : (
                        <Badge tone="success">Actif</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/stock/ingredients" params={filters} />
        </>
      )}
    </>
  );
}
