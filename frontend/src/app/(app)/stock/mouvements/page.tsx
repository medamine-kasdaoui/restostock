import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button, LinkButton } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, Forbidden, PageHeader } from "@/components/ui/States";
import { MovementFilterFields } from "@/components/stock/MovementFilterFields";
import { StockNav } from "@/components/stock/StockNav";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDateTime, pageParam, param, toQuery } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import {
  MOVEMENT_DIRECTION_LABELS,
  MOVEMENT_SOURCE_LABELS,
  MOVEMENT_TYPE_LABELS,
  movementTone,
  signedQuantity,
  type MovementView,
} from "@/lib/stock";
import type { Page } from "@/lib/types";

export const metadata: Metadata = { title: "Mouvements de stock" };

export default async function MovementsPage({ searchParams }: PageProps<"/stock/mouvements">) {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_READ)) return <Forbidden />;

  const sp = await searchParams;
  const filters = { type: param(sp.type), ingredientId: param(sp.ingredientId), search: param(sp.search) };
  const page = pageParam(sp.page);

  // Le backend n'a pas de filtre texte : on passe l'ingrédient via ingredientId
  // (choisi depuis l'URL par la page ingredient) et le type ci-dessus.
  const data = await apiGet<Page<MovementView>>(
    `/stock/movements${toQuery({ type: filters.type, ingredientId: filters.ingredientId, page, pageSize: 20 })}`,
  );
  if (!data) return <Forbidden />;

  const canAdjust = can(me.user, Permission.STOCK_ADJUST);
  const filtered = filters.type || filters.ingredientId;

  return (
    <>
      <PageHeader
        title="Mouvements de stock"
        description="Journal immuable : entrées, sorties, pertes et corrections."
        actions={
          canAdjust && (
            <LinkButton href="/stock/mouvements/nouveau">
              <Icon name="plus" className="h-4 w-4" /> Nouveau mouvement
            </LinkButton>
          )
        }
      />
      <StockNav />

      <Form action="/stock/mouvements" className="mb-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <MovementFilterFields initialType={filters.type ?? undefined} initialIngredientId={filters.ingredientId ?? undefined} />
        <Button type="submit" variant="secondary">
          <Icon name="search" className="h-4 w-4" /> Filtrer
        </Button>
        {filtered && (
          <LinkButton href="/stock/mouvements" variant="ghost" className="justify-self-start">
            Effacer
          </LinkButton>
        )}
      </Form>

      {filters.ingredientId && (
        <p className="mb-3 text-sm text-slate-600">
          Filtrage sur un seul ingrédient.{" "}
          <Link href="/stock/mouvements" className="font-medium text-brand-700 hover:underline">Voir tous les mouvements</Link>
        </p>
      )}

      {data.items.length === 0 ? (
        <EmptyState
          title={filtered ? "Aucun mouvement ne correspond" : "Aucun mouvement"}
          description={filtered ? "Modifiez les filtres pour élargir la recherche." : "Les mouvements enregistrés apparaîtront ici."}
          action={canAdjust && !filtered && <LinkButton href="/stock/mouvements/nouveau">Saisir un mouvement</LinkButton>}
        />
      ) : (
        <>
          {/* Telephone : cartes. Ordinateur : tableau. */}
          <ul className="space-y-2 md:hidden">
            {data.items.map((m) => (
              <li key={m.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <span className="flex items-start justify-between gap-2">
                  <Link href={`/stock/ingredients/${m.ingredientId}`} className="font-semibold text-brand-800">
                    {m.ingredientName}
                  </Link>
                  <Badge tone={movementTone(m.type)}>{MOVEMENT_TYPE_LABELS[m.type]}</Badge>
                </span>
                <span className="mt-1 flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-semibold">{signedQuantity(m)}</span>
                  {m.lotNumber && <span className="text-slate-500">lot {m.lotNumber}</span>}
                </span>
                <span className="mt-1 block text-xs text-slate-500">
                  {formatDateTime(m.createdAt, me.timezone)}
                  {m.reason && ` · ${m.reason}`}
                  {m.sourceType !== "MANUAL" && ` · ${MOVEMENT_SOURCE_LABELS[m.sourceType]}`}
                </span>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Date</th>
                  <th scope="col" className="px-4 py-3 font-medium">Ingrédient</th>
                  <th scope="col" className="px-4 py-3 font-medium">Type</th>
                  <th scope="col" className="px-4 py-3 font-medium">Quantité</th>
                  <th scope="col" className="px-4 py-3 font-medium">Lot</th>
                  <th scope="col" className="px-4 py-3 font-medium">Motif / source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">{formatDateTime(m.createdAt, me.timezone)}</td>
                    <td className="px-4 py-3">
                      <Link href={`/stock/ingredients/${m.ingredientId}`} className="font-medium text-brand-800 hover:underline">
                        {m.ingredientName}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={movementTone(m.type)}>
                        {MOVEMENT_TYPE_LABELS[m.type]}
                        {m.type === "CORRECTION" && m.direction ? ` · ${MOVEMENT_DIRECTION_LABELS[m.direction]}` : ""}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-semibold">{signedQuantity(m)}</td>
                    <td className="px-4 py-3 text-slate-600">{m.lotNumber ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {m.reason ?? MOVEMENT_SOURCE_LABELS[m.sourceType]}
                      {m.reason && m.sourceType !== "MANUAL" && <span className="text-slate-400"> · {MOVEMENT_SOURCE_LABELS[m.sourceType]}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/stock/mouvements" params={filters} />
        </>
      )}
    </>
  );
}
