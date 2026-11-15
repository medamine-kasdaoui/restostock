import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { inputClass } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, Forbidden, PageHeader } from "@/components/ui/States";
import { ResolveAlertButton } from "@/components/stock/ResolveAlertButton";
import { StockNav } from "@/components/stock/StockNav";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDateTime, pageParam, param, toQuery } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import { alertTone, ALERT_STATUS_LABELS, ALERT_TYPE_LABELS, type AlertView } from "@/lib/stock";
import type { Page } from "@/lib/types";

export const metadata: Metadata = { title: "Alertes de stock" };

export default async function AlertsPage({ searchParams }: PageProps<"/stock/alertes">) {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_READ)) return <Forbidden />;

  const sp = await searchParams;
  const filters = { status: param(sp.status), type: param(sp.type) };
  const page = pageParam(sp.page);

  const data = await apiGet<Page<AlertView>>(`/stock/alerts${toQuery({ ...filters, page, pageSize: 20 })}`);
  if (!data) return <Forbidden />;

  const canAdjust = can(me.user, Permission.STOCK_ADJUST);
  const filtered = filters.status || filters.type;

  return (
    <>
      <PageHeader title="Alertes" description="Ruptures, stocks bas et péremptions, recalculés après chaque mouvement." />
      <StockNav />

      <Form action="/stock/alertes" className="mb-4 grid gap-2 sm:grid-cols-[auto_auto_auto]">
        <label className="sr-only" htmlFor="status">Statut</label>
        <select id="status" name="status" defaultValue={filters.status ?? ""} className={inputClass}>
          <option value="">Tous les statuts</option>
          <option value="OPEN">Ouvertes</option>
          <option value="RESOLVED">Résolues</option>
        </select>
        <label className="sr-only" htmlFor="type">Type</label>
        <select id="type" name="type" defaultValue={filters.type ?? ""} className={inputClass}>
          <option value="">Tous les types</option>
          {(["OUT_OF_STOCK", "LOW_STOCK", "EXPIRY_SOON", "EXPIRED"] as const).map((t) => (
            <option key={t} value={t}>{ALERT_TYPE_LABELS[t]}</option>
          ))}
        </select>
        <Button type="submit" variant="secondary">
          <Icon name="search" className="h-4 w-4" /> Filtrer
        </Button>
      </Form>

      {data.items.length === 0 ? (
        <EmptyState
          title={filtered ? "Aucune alerte ne correspond" : "Aucune alerte"}
          description={filtered ? "Modifiez les filtres." : "Votre stock est au-dessus des seuils et aucune péremption n'est proche."}
        />
      ) : (
        <>
          <ul className="space-y-2">
            {data.items.map((a) => (
              <li key={a.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <Link href={`/stock/ingredients/${a.ingredientId}`} className="font-semibold text-brand-800 hover:underline">
                        {a.ingredientName}
                      </Link>
                      <Badge tone={alertTone(a.type)}>{ALERT_TYPE_LABELS[a.type]}</Badge>
                      {a.status === "RESOLVED" && <Badge tone="neutral">{ALERT_STATUS_LABELS.RESOLVED}</Badge>}
                    </p>
                    <p className="mt-1 text-sm text-slate-700">{a.message}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDateTime(a.createdAt, me.timezone)}
                      {a.resolvedAt && ` · résolue le ${formatDateTime(a.resolvedAt, me.timezone)}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {canAdjust && a.status === "OPEN" && <ResolveAlertButton alertId={a.id} />}
                    <Link
                      href={`/stock/mouvements/nouveau?ingredientId=${a.ingredientId}&type=ENTRY`}
                      className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      Réapprovisionner
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/stock/alertes" params={filters} />
        </>
      )}
    </>
  );
}
