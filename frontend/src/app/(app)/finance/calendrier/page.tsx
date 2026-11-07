import Link from "next/link";
import { apiGet, requireMe } from "@/lib/api-server";
import { canAny } from "@/lib/permissions";
import { Forbidden, PageHeader } from "@/components/ui/States";
import type { PaymentCalendar } from "@/lib/payment-calendar";
import { PaymentCalendarView } from "@/components/finance/PaymentCalendarView";

export const metadata = { title: "Calendrier des paiements fournisseurs" };

export default async function PaymentCalendarPage() {
  const me = await requireMe();
  if (!canAny(me.user, ["analytics.view", "supplier.payments.manage"])) return <Forbidden />;
  const data = await apiGet<PaymentCalendar>("/finance/calendar");
  if (!data) return <p>Données indisponibles.</p>;
  return <>
    <Link href="/finance" className="text-sm font-medium text-brand-700">← Vue d’ensemble Finance</Link>
    <PageHeader title="Calendrier des paiements fournisseurs" description="Échéances des factures fournisseurs et des dépenses, retards et caisse disponible." />
    <PaymentCalendarView key={me.user.organizationId} initial={data} />
  </>;
}
