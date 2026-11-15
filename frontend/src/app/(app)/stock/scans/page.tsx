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
import { formatDateTime, pageParam, param, toQuery } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import {
  SCAN_DOCUMENT_TYPE_LABELS,
  SCAN_STATUS_LABELS,
  scanTone,
  type ScanStatus,
  type ScanView,
} from "@/lib/stock";
import type { Page } from "@/lib/types";

export const metadata: Metadata = { title: "Scans de documents" };

const STATUSES: ScanStatus[] = ["PENDING", "CONFIRMED", "REJECTED", "FAILED"];

export default async function ScansPage({ searchParams }: PageProps<"/stock/scans">) {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_READ)) return <Forbidden />;

  const sp = await searchParams;
  const filters = { status: param(sp.status) };
  const page = pageParam(sp.page);

  const data = await apiGet<Page<ScanView>>(`/stock/scans${toQuery({ ...filters, page, pageSize: 20 })}`);
  if (!data) return <Forbidden />;

  const canAdjust = can(me.user, Permission.STOCK_ADJUST);
  const filtered = !!filters.status;

  return (
    <>
      <PageHeader
        title="Scans de documents"
        description="Photographiez une facture ou un bon de livraison : rien n'entre en stock sans votre confirmation."
        actions={
          canAdjust && (
            <LinkButton href="/stock/scans/nouveau">
              <Icon name="plus" className="h-4 w-4" /> Nouveau scan
            </LinkButton>
          )
        }
      />
      <StockNav />

      <Form action="/stock/scans" className="mb-4 grid gap-2 sm:grid-cols-[auto_auto]">
        <label className="sr-only" htmlFor="status">Statut</label>
        <select id="status" name="status" defaultValue={filters.status ?? ""} className={inputClass}>
          <option value="">Tous les statuts</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{SCAN_STATUS_LABELS[s]}</option>
          ))}
        </select>
        <Button type="submit" variant="secondary">
          <Icon name="search" className="h-4 w-4" /> Filtrer
        </Button>
      </Form>

      {data.items.length === 0 ? (
        <EmptyState
          title={filtered ? "Aucun scan ne correspond" : "Aucun scan"}
          description={
            filtered
              ? "Modifiez le filtre."
              : canAdjust
                ? "Photographiez votre première facture pour tester le flux."
                : "Aucun document n'a encore été téléversé."
          }
          action={
            canAdjust && !filtered ? (
              <LinkButton href="/stock/scans/nouveau" variant="secondary">
                Photographier un document
              </LinkButton>
            ) : undefined
          }
        />
      ) : (
        <>
          <ul className="space-y-2">
            {data.items.map((s) => (
              <li key={s.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <Link href={`/stock/scans/${s.id}`} className="font-semibold text-brand-800 hover:underline">
                        {SCAN_DOCUMENT_TYPE_LABELS[s.documentType]}
                      </Link>
                      <Badge tone={scanTone(s.status)}>{SCAN_STATUS_LABELS[s.status]}</Badge>
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      déposé le {formatDateTime(s.createdAt, me.timezone)}
                      {s.confirmedAt && ` · traité le ${formatDateTime(s.confirmedAt, me.timezone)}`}
                      {s.extractedData && ` · ${s.extractedData.lines.length} ligne(s) reconnue(s)`}
                    </p>
                    {s.errorMessage && <p className="mt-1 text-sm text-slate-600">{s.errorMessage}</p>}
                  </div>
                  <Link
                    href={`/stock/scans/${s.id}`}
                    className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Ouvrir
                  </Link>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/stock/scans" params={filters} />
        </>
      )}
    </>
  );
}
