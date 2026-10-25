import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { LinkButton } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Alert, EmptyState, PageHeader, StatCard } from "@/components/ui/States";
import { StockNav } from "@/components/stock/StockNav";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDateTime } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import { alertTone, ALERT_TYPE_LABELS, INVENTORY_STATUS_LABELS, movementTone, MOVEMENT_TYPE_LABELS, signedQuantity, type AlertView, type IngredientView, type InventoryView, type LotView, type MovementView } from "@/lib/stock";
import type { Page } from "@/lib/types";

export const metadata: Metadata = { title: "Inventaire" };

/**
 * Tableau de bord du module 2 : chiffres recalcules par le serveur (aucune
 * donnee statique), alertes a traiter et raccourcis vers les actions du jour.
 */
export default async function StockDashboardPage() {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_READ)) {
    return (
      <>
        <PageHeader title="Inventaire" description="Stock physique et mouvements." />
        <Alert tone="error">Votre rôle ne permet pas de consulter le stock.</Alert>
      </>
    );
  }

  const canAdjust = can(me.user, Permission.STOCK_ADJUST);
  const canManage = can(me.user, Permission.STOCK_MANAGE);

  const [lowStock, expiring, alerts, inventories, movements] = await Promise.all([
    apiGet<Page<IngredientView>>("/stock/ingredients?lowStock=true&pageSize=8"),
    apiGet<Page<LotView>>("/stock/lots?expiringSoon=true&pageSize=8"),
    apiGet<Page<AlertView>>("/stock/alerts?status=OPEN&pageSize=6"),
    apiGet<Page<InventoryView>>("/stock/inventories?pageSize=5"),
    apiGet<Page<MovementView>>("/stock/movements?pageSize=6"),
  ]);

  const openAlerts = alerts?.items ?? [];
  const inProgress = inventories?.items.find((i) => i.status === "IN_PROGRESS") ?? null;
  const recent = movements?.items ?? [];

  return (
    <>
      <PageHeader
        title="Inventaire"
        description="Stock physique, mouvements et alertes de votre restaurant."
        actions={
          canAdjust && (
            <LinkButton href="/stock/mouvements/nouveau">
              <Icon name="plus" className="h-4 w-4" /> Saisir un mouvement
            </LinkButton>
          )
        }
      />
      <StockNav />
      {can(me.user, Permission.ANALYTICS_VIEW) && <Link href="/finance/rapports" className="my-4 inline-block text-sm font-semibold text-brand-700 underline">Consulter la valorisation des pertes et les rapports financiers →</Link>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Alertes ouvertes"
          value={openAlerts.length}
          hint={alerts && alerts.total > openAlerts.length ? `${alerts.total} au total` : "À traiter"}
        />
        <StatCard label="Sous le seuil" value={lowStock?.total ?? 0} hint="Ingrédients sous minStock" />
        <StatCard label="Péremptions 7 jours" value={expiring?.total ?? 0} hint="Lots à surveiller" />
        <StatCard
          label="Inventaire"
          value={inProgress ? INVENTORY_STATUS_LABELS[inProgress.status] : "Aucun"}
          hint={inProgress ? `${inProgress.countedCount}/${inProgress.linesCount} lignes comptées` : "Aucun en cours"}
        />
      </div>

      {canAdjust && !inProgress && (
        <div className="mt-4">
          <LinkButton href="/stock/inventaires" variant="secondary">
            Démarrer un inventaire
          </LinkButton>
        </div>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle
            action={
              <Link href="/stock/alertes" className="text-sm font-medium text-brand-700 hover:underline">
                Tout voir
              </Link>
            }
          >
            Alertes à traiter
          </CardTitle>
          {openAlerts.length === 0 ? (
            <EmptyState title="Aucune alerte" description="Ruptures, stocks bas et péremptions proches apparaîtront ici." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {openAlerts.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{a.ingredientName}</p>
                    <p className="mt-0.5 text-sm text-slate-600">{a.message}</p>
                    <p className="mt-1 text-xs text-slate-500">{formatDateTime(a.createdAt, me.timezone)}</p>
                  </div>
                  <Badge tone={alertTone(a.type)}>{ALERT_TYPE_LABELS[a.type]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle
            action={
              <Link href="/stock/mouvements" className="text-sm font-medium text-brand-700 hover:underline">
                Tout voir
              </Link>
            }
          >
            Derniers mouvements
          </CardTitle>
          {recent.length === 0 ? (
            <EmptyState
              title="Aucun mouvement"
              description="Entrées, sorties et pertes enregistrées apparaîtront ici."
              action={canAdjust && <LinkButton href="/stock/mouvements/nouveau">Saisir un mouvement</LinkButton>}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {recent.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{m.ingredientName}</p>
                    <p className="text-xs text-slate-500">{formatDateTime(m.createdAt, me.timezone)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={`text-sm font-semibold ${m.type === "LOSS" ? "text-red-700" : "text-slate-900"}`}>
                      {signedQuantity(m)}
                    </span>
                    <Badge tone={movementTone(m.type)}>{MOVEMENT_TYPE_LABELS[m.type]}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {canManage && (
        <div className="mt-6">
          <Card>
            <CardTitle>Gestion</CardTitle>
            <div className="flex flex-wrap gap-2">
              <LinkButton href="/stock/ingredients/nouveau" variant="secondary">
                <Icon name="plus" className="h-4 w-4" /> Nouvel ingrédient
              </LinkButton>
              <LinkButton href="/stock/lots" variant="secondary">Réceptionner un lot</LinkButton>
              <LinkButton href="/stock/categories" variant="secondary">Gérer les catégories</LinkButton>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
