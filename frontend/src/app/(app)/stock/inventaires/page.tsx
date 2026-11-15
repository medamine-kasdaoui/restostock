import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, Forbidden, PageHeader } from "@/components/ui/States";
import { StartInventoryButton } from "@/components/stock/StartInventoryButton";
import { StockNav } from "@/components/stock/StockNav";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDateTime, pageParam, toQuery } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import { INVENTORY_STATUS_LABELS, type InventoryStatus, type InventoryView } from "@/lib/stock";
import type { Page } from "@/lib/types";

export const metadata: Metadata = { title: "Inventaires" };

function inventoryTone(status: InventoryStatus): "success" | "warning" | "neutral" {
  if (status === "VALIDATED") return "success";
  if (status === "IN_PROGRESS") return "warning";
  return "neutral";
}

export default async function InventoriesPage({ searchParams }: PageProps<"/stock/inventaires">) {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_READ)) return <Forbidden />;

  const sp = await searchParams;
  const page = pageParam(sp.page);
  const data = await apiGet<Page<InventoryView>>(`/stock/inventories${toQuery({ page, pageSize: 20 })}`);
  if (!data) return <Forbidden />;

  const canAdjust = can(me.user, Permission.STOCK_ADJUST);
  const hasOpen = data.items.some((i) => i.status === "IN_PROGRESS");

  return (
    <>
      <PageHeader
        title="Inventaires"
        description="Comptage physique : les écarts motivés deviennent des corrections tracées, jamais des suppressions."
        actions={
          canAdjust && !hasOpen && <StartInventoryButton />
        }
      />
      <StockNav />

      {hasOpen && (
        <p className="mb-4 text-sm text-slate-600">
          Un inventaire est déjà en cours : terminez-le ou annulez-le avant d’en ouvrir un autre.
        </p>
      )}

      {data.items.length === 0 ? (
        <EmptyState
          title="Aucun inventaire"
          description="Lancez un inventaire pour comparer le stock théorique au stock compté physiquement."
          action={canAdjust && <StartInventoryButton />}
        />
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {data.items.map((i) => (
              <li key={i.id}>
                <Link href={`/stock/inventaires/${i.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 active:bg-slate-50">
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold">{i.label ?? `Inventaire du ${formatDateTime(i.createdAt, me.timezone)}`}</span>
                    <Badge tone={inventoryTone(i.status)}>{INVENTORY_STATUS_LABELS[i.status]}</Badge>
                  </span>
                  <span className="mt-1 block text-sm text-slate-600">
                    {i.countedCount}/{i.linesCount} lignes comptées{i.discrepanciesCount > 0 && ` · ${i.discrepanciesCount} écart(s)`}
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">{formatDateTime(i.createdAt, me.timezone)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Libellé</th>
                  <th scope="col" className="px-4 py-3 font-medium">Ouvert le</th>
                  <th scope="col" className="px-4 py-3 font-medium">Avancement</th>
                  <th scope="col" className="px-4 py-3 font-medium">Écarts</th>
                  <th scope="col" className="px-4 py-3 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link href={`/stock/inventaires/${i.id}`} className="font-medium text-brand-800 hover:underline">
                        {i.label ?? `Inventaire du ${formatDateTime(i.createdAt, me.timezone)}`}
                      </Link>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">{formatDateTime(i.createdAt, me.timezone)}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {i.countedCount}/{i.linesCount} lignes
                    </td>
                    <td className="px-4 py-3">
                      {i.discrepanciesCount > 0 ? (
                        <Badge tone="warning">{i.discrepanciesCount} écart(s)</Badge>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={inventoryTone(i.status)}>{INVENTORY_STATUS_LABELS[i.status]}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/stock/inventaires" params={{}} />
        </>
      )}

      {canAdjust && (
        <div className="mt-4">
          <p className="text-xs text-slate-500">
            <Icon name="alert" className="mr-1 inline h-3.5 w-3.5" />
            Aucun stock n’est modifié à l’ouverture : les corrections ne sont générées qu’à la validation, avec un motif obligatoire par écart.
          </p>
        </div>
      )}
    </>
  );
}
