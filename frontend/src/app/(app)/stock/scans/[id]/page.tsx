import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { LinkButton } from "@/components/ui/Button";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { ScanStudio } from "@/components/stock/ScanStudio";
import { StockNav } from "@/components/stock/StockNav";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDateTime } from "@/lib/format";
import { can, Permission } from "@/lib/permissions";
import {
  SCAN_DOCUMENT_TYPE_LABELS,
  SCAN_STATUS_LABELS,
  scanTone,
  type ScanView,
} from "@/lib/stock";

export const metadata: Metadata = { title: "Détail d'un scan" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ScanPage({ params }: PageProps<"/stock/scans/[id]">) {
  const me = await requireMe();
  if (!can(me.user, Permission.STOCK_READ)) return <Forbidden />;

  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const scan = await apiGet<ScanView>(`/stock/scans/${id}`);
  if (!scan) notFound();

  return (
    <>
      <PageHeader
        title={`${SCAN_DOCUMENT_TYPE_LABELS[scan.documentType]} du ${formatDateTime(scan.createdAt, me.timezone)}`}
        description="Vérifiez les lignes reçues puis confirmez : le stock n'est impacté qu'à la confirmation."
        actions={
          <LinkButton href="/stock/scans" variant="secondary">
            Retour à la liste
          </LinkButton>
        }
      />
      <StockNav />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Badge tone={scanTone(scan.status)}>{SCAN_STATUS_LABELS[scan.status]}</Badge>
        {scan.confidence && <span className="text-sm text-slate-600">confiance OCR : {scan.confidence}</span>}
      </div>

      <ScanStudio
        scan={scan}
        canManage={can(me.user, Permission.STOCK_MANAGE)}
        canAdjust={can(me.user, Permission.STOCK_ADJUST)}
      />
    </>
  );
}
