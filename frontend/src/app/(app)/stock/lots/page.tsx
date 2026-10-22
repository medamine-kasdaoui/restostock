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
import { formatDate, pageParam, param, toQuery } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import { daysToExpiry, lotTone, LOT_STATUS_LABELS, type LotView } from "@/lib/stock";
import type { Page } from "@/lib/types";

export const metadata: Metadata = { title: "Lots et péremptions" };

export default async function LotsPage({ searchParams }: PageProps<"/stock/lots">) {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_READ)) return <Forbidden />;

  const sp = await searchParams;
  const filters = { status: param(sp.status), expiringSoon: param(sp.expiringSoon) };
  const page = pageParam(sp.page);

  const data = await apiGet<Page<LotView>>(`/stock/lots${toQuery({ ...filters, page, pageSize: 20 })}`);
  if (!data) return <Forbidden />;

  const canManage = can(me.user, Permission.STOCK_MANAGE);
  const filtered = filters.status || filters.expiringSoon;

  return (
    <>
      <PageHeader
        title="Lots et péremptions"
        description="Suivi FEFO : les lots les plus proches de la péremption partent en premier."
        actions={
          canManage && (
            <LinkButton href="/stock/lots/nouvelle">
              <Icon name="plus" className="h-4 w-4" /> Réceptionner
            </LinkButton>
          )
        }
      />
      <StockNav />

      <Form action="/stock/lots" className="mb-4 grid gap-2 sm:grid-cols-[auto_auto_auto]">
        <label className="sr-only" htmlFor="status">Statut</label>
        <select id="status" name="status" defaultValue={filters.status ?? ""} className={inputClass}>
          <option value="">Tous les statuts</option>
          {(["ACTIVE", "CONSUMED", "EXPIRED", "DISCARDED"] as const).map((s) => (
            <option key={s} value={s}>{LOT_STATUS_LABELS[s]}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="expiringSoon">Péremption</label>
        <select id="expiringSoon" name="expiringSoon" defaultValue={filters.expiringSoon ?? ""} className={inputClass}>
          <option value="">Toutes les péremptions</option>
          <option value="true">À surveiller (7 jours)</option>
        </select>
        <Button type="submit" variant="secondary">
          <Icon name="search" className="h-4 w-4" /> Filtrer
        </Button>
      </Form>

      {data.items.length === 0 ? (
        <EmptyState
          title={filtered ? "Aucun lot ne correspond" : "Aucun lot"}
          description={filtered ? "Modifiez les filtres." : "Les réceptions fournisseurs créent les lots, avec leur date de péremption."}
          action={canManage && !filtered && <LinkButton href="/stock/lots/nouvelle">Réceptionner un lot</LinkButton>}
        />
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {data.items.map((l) => {
              const days = daysToExpiry(l.expiryDate);
              return (
                <li key={l.id}>
                  <Link href={`/stock/ingredients/${l.ingredientId}`} className="block rounded-xl border border-slate-200 bg-white p-4 active:bg-slate-50">
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-semibold">{l.ingredientName}</span>
                      <Badge tone={lotTone(l.status)}>{LOT_STATUS_LABELS[l.status]}</Badge>
                    </span>
                    <span className="mt-1 block text-sm text-slate-600">
                      Lot {l.lotNumber} · reste {l.remainingQty}/{l.receivedQty}
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      {l.expiryDate
                        ? `Péremption ${formatDate(l.expiryDate, me.timezone)}${days !== null ? (days <= 0 ? " · périmé" : ` · dans ${days} j`) : ""}`
                        : "Sans date de péremption"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Ingrédient</th>
                  <th scope="col" className="px-4 py-3 font-medium">Lot</th>
                  <th scope="col" className="px-4 py-3 font-medium">Reste / reçu</th>
                  <th scope="col" className="px-4 py-3 font-medium">Péremption</th>
                  <th scope="col" className="px-4 py-3 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((l) => {
                  const days = daysToExpiry(l.expiryDate);
                  const late = days !== null && days <= 0 && l.status === "ACTIVE";
                  const soon = days !== null && days > 0 && days <= 7 && l.status === "ACTIVE";
                  return (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <Link href={`/stock/ingredients/${l.ingredientId}`} className="font-medium text-brand-800 hover:underline">
                          {l.ingredientName}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{l.lotNumber}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-semibold">{l.remainingQty}</span>
                        <span className="text-slate-600"> / {l.receivedQty}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {l.expiryDate ? (
                          <span className={late ? "font-semibold text-red-700" : soon ? "font-semibold text-amber-700" : "text-slate-700"}>
                            {formatDate(l.expiryDate, me.timezone)}
                            {days !== null && (late ? " · périmé" : ` · ${days} j`)}
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={lotTone(l.status)}>{LOT_STATUS_LABELS[l.status]}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/stock/lots" params={filters} />
        </>
      )}

      <p className="mt-4 text-xs text-slate-500">
        Unités de base : g, mL, pièce. Les quantités restent dans leur famille (masse ou volume).
        {data.items.length > 0 && ` · Tri FEFO par péremption croissante.`}
      </p>
    </>
  );
}
