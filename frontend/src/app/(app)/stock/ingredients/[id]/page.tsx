import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { LinkButton } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Alert, EmptyState, Forbidden, PageHeader } from "@/components/ui/States";
import { IngredientForm } from "@/components/stock/IngredientForm";
import { StockNav } from "@/components/stock/StockNav";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDate, formatDateTime } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import {
  BASE_UNIT_LABELS,
  daysToExpiry,
  lotTone,
  LOT_STATUS_LABELS,
  movementTone,
  MOVEMENT_SOURCE_LABELS,
  MOVEMENT_TYPE_LABELS,
  signedQuantity,
  type BaseUnit,
  type CategoryView,
  type IngredientDetail,
  type MovementView,
} from "@/lib/stock";
import type { Page } from "@/lib/types";

export const metadata: Metadata = { title: "Fiche ingrédient" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function IngredientPage({ params, searchParams }: PageProps<"/stock/ingredients/[id]">) {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_READ)) return <Forbidden />;

  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const [ingredient, movements, categories] = await Promise.all([
    apiGet<IngredientDetail>(`/stock/ingredients/${id}`),
    apiGet<Page<MovementView>>(`/stock/movements?ingredientId=${id}&pageSize=10`),
    apiGet<Page<CategoryView>>("/stock/categories?pageSize=50"),
  ]);
  if (!ingredient) notFound();

  const { cree } = await searchParams;
  const canManage = can(me.user, Permission.STOCK_MANAGE);
  const unit = BASE_UNIT_LABELS[ingredient.baseUnit as BaseUnit];
  const recent = movements?.items ?? [];

  return (
    <>
      <PageHeader
        title={ingredient.name}
        description={`${ingredient.categoryName ?? "Sans catégorie"} · ${ingredient.location ?? "Emplacement non précisé"}`}
        actions={
          <LinkButton href="/stock/ingredients" variant="secondary">
            Retour à la liste
          </LinkButton>
        }
      />
      <StockNav />

      {cree && (
        <div className="mb-4">
          <Alert tone="success">Ingrédient créé. Vous pouvez maintenant enregistrer une réception pour ce dernier.</Alert>
        </div>
      )}

      {/* Bandeau de synthese : stock recalcule par le serveur a chaque demande. */}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="!p-4">
          <p className="text-sm text-slate-600">Stock actuel</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {ingredient.stock} <span className="text-base font-semibold text-slate-600">{unit}</span>
          </p>
          {ingredient.belowMinStock && (
            <p className="mt-1">
              <Badge tone="danger">Sous le seuil de {ingredient.minStock} {unit}</Badge>
            </p>
          )}
        </Card>
        <Card className="!p-4">
          <p className="text-sm text-slate-600">Seuil d’alerte</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {ingredient.minStock} <span className="text-base font-semibold text-slate-600">{unit}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Alerte péremption {ingredient.expiryWarningDays} j avant</p>
        </Card>
        <Card className="!p-4">
          <p className="text-sm text-slate-600">État</p>
          <p className="mt-1">
            {ingredient.active ? <Badge tone="success">Actif</Badge> : <Badge tone="neutral">Archivé</Badge>}
          </p>
          <p className="mt-2 text-xs text-slate-500">{ingredient.lotsCount} lot(s) actif(s)</p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle
            action={
              <LinkButton href={`/stock/mouvements/nouveau?ingredientId=${ingredient.id}`} variant="secondary" className="!min-h-9 !px-3 !text-xs">
                Mouvement
              </LinkButton>
            }
          >
            Lots
          </CardTitle>
          {ingredient.lots.length === 0 ? (
            <EmptyState title="Aucun lot" description="Les réceptions fournisseurs apparaîtront ici, triées par date de péremption." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {ingredient.lots.map((l) => {
                const days = daysToExpiry(l.expiryDate);
                return (
                  <li key={l.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{l.lotNumber}</p>
                      <p className="text-sm text-slate-600">
                        Reste {l.remainingQty}/{l.receivedQty} {unit}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {l.expiryDate ? `Péremption ${formatDate(l.expiryDate, me.timezone)}` : "Sans date de péremption"}
                        {l.expiryDate && days !== null && (
                          <span className={days <= 0 ? "font-semibold text-red-700" : days <= ingredient.expiryWarningDays ? "font-semibold text-amber-700" : ""}>
                            {" "}· {days <= 0 ? "périmé" : `dans ${days} j`}
                          </span>
                        )}
                      </p>
                    </div>
                    <Badge tone={lotTone(l.status)}>{LOT_STATUS_LABELS[l.status]}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle
            action={
              <LinkButton href={`/stock/mouvements?ingredientId=${ingredient.id}`} variant="secondary" className="!min-h-9 !px-3 !text-xs">
                Journal
              </LinkButton>
            }
          >
            Derniers mouvements
          </CardTitle>
          {recent.length === 0 ? (
            <EmptyState title="Aucun mouvement" description="Entrées, sorties, pertes et corrections de cet ingrédient." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {recent.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {signedQuantity(m)} {unit}
                      {m.lotNumber && <span className="ml-2 text-xs font-normal text-slate-500">lot {m.lotNumber}</span>}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDateTime(m.createdAt, me.timezone)}
                      {m.sourceType !== "MANUAL" && ` · ${MOVEMENT_SOURCE_LABELS[m.sourceType]}`}
                      {m.reason && ` · ${m.reason}`}
                    </p>
                  </div>
                  <Badge tone={movementTone(m.type)}>{MOVEMENT_TYPE_LABELS[m.type]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-4">
        {canManage ? (
          <IngredientForm ingredient={ingredient} categories={(categories?.items ?? []).filter((c) => c.active)} basePath="/stock/ingredients" />
        ) : (
          <Card>
            <CardTitle>Fiche</CardTitle>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-600">Nom</dt>
                <dd className="font-medium">{ingredient.name}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-600">Unité de base</dt>
                <dd className="font-medium">{unit}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-600">Emplacement</dt>
                <dd className="font-medium">{ingredient.location ?? "—"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-600">Créé le</dt>
                <dd className="font-medium">{formatDateTime(ingredient.createdAt, me.timezone)}</dd>
              </div>
            </dl>
            <p className="mt-4 text-sm text-slate-600">Seul un profil avec le droit « gérer le stock » peut modifier cette fiche.</p>
          </Card>
        )}
      </div>
    </>
  );
}
