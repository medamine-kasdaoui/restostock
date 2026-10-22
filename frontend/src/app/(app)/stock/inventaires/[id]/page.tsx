import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { LinkButton } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { InventoryCountPanel } from "@/components/stock/InventoryCountPanel";
import { StockNav } from "@/components/stock/StockNav";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDateTime } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import { INVENTORY_STATUS_LABELS, type InventoryDetail, type InventoryStatus } from "@/lib/stock";

export const metadata: Metadata = { title: "Inventaire" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function inventoryTone(status: InventoryStatus): "success" | "warning" | "neutral" {
  if (status === "VALIDATED") return "success";
  if (status === "IN_PROGRESS") return "warning";
  return "neutral";
}

export default async function InventoryPage({ params }: PageProps<"/stock/inventaires/[id]">) {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_READ)) return <Forbidden />;

  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const inventory = await apiGet<InventoryDetail>(`/stock/inventories/${id}`);
  if (!inventory) notFound();

  const canAdjust = can(me.user, Permission.STOCK_ADJUST);
  const canValidate = can(me.user, Permission.STOCK_MANAGE);

  return (
    <>
      <PageHeader
        title={inventory.label ?? `Inventaire du ${formatDateTime(inventory.createdAt, me.timezone)}`}
        description={`Ouvert le ${formatDateTime(inventory.createdAt, me.timezone)} · ${inventory.linesCount} ligne(s)`}
        actions={
          <LinkButton href="/stock/inventaires" variant="secondary">
            Retour à la liste
          </LinkButton>
        }
      />
      <StockNav />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Badge tone={inventoryTone(inventory.status)}>{INVENTORY_STATUS_LABELS[inventory.status]}</Badge>
        <span className="text-sm text-slate-600">
          {inventory.countedCount}/{inventory.linesCount} lignes comptées
          {inventory.discrepanciesCount > 0 && ` · ${inventory.discrepanciesCount} écart(s)`}
        </span>
        {inventory.validatedAt && (
          <span className="text-sm text-slate-600">validé le {formatDateTime(inventory.validatedAt, me.timezone)}</span>
        )}
      </div>

      {inventory.status !== "IN_PROGRESS" && (
        <div className="mb-4">
          <Card>
            <CardTitle>
              {inventory.status === "VALIDATED" ? "Inventaire validé" : "Inventaire annulé"}
            </CardTitle>
            <p className="text-sm text-slate-600">
              {inventory.status === "VALIDATED"
                ? `${inventory.discrepanciesCount} écart(s) ont été transformés en mouvements de correction tracés. Retrouvez-les dans le journal des mouvements.`
                : "Aucun stock n'a été modifié : les compteurs de cet inventaire ont été abandonnés."}
            </p>
            <div className="mt-4">
              <LinkButton href={`/stock/mouvements?type=CORRECTION`} variant="secondary">
                Voir les corrections
              </LinkButton>
            </div>
          </Card>
        </div>
      )}

      <InventoryCountPanel inventory={inventory} canAdjust={canAdjust && inventory.status === "IN_PROGRESS"} canValidate={canValidate && inventory.status === "IN_PROGRESS"} />
    </>
  );
}
