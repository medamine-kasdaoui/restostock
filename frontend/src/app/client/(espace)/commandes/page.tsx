import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, PageHeader } from "@/components/ui/States";
import { apiGetClient } from "@/lib/api-server";
import { CHANNEL_LABELS, ORDER_STATUS_LABELS, PAYMENT_CHOICE_LABELS, PAYMENT_STATUS_LABELS, stateTone } from "@/lib/labels";
import type { ClientOrder } from "@/lib/types";

export const metadata: Metadata = { title: "Mes commandes" };

const tnd = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const fullDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" });

/** Historique des commandes DU client connecte (le serveur filtre par customerId). */
export default async function MyOrdersPage() {
  const data = await apiGetClient<{ items: ClientOrder[]; total: number }>("/client/orders");
  const orders = data?.items ?? [];

  return (
    <>
      <PageHeader title="Mes commandes" description={orders.length ? `${orders.length} commande(s) au total` : "Votre historique de commandes"} />

      {orders.length === 0 ? (
        <EmptyState
          title="Aucune commande pour le moment"
          description="Vos commandes apparaîtront ici avec leur statut de préparation et de paiement."
          action={
            <Link href="/m/lejasmin" className="inline-flex min-h-11 items-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800">
              Voir le menu
            </Link>
          }
        />
      ) : (
        <ul className="space-y-3">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/client/commandes/${order.id}`}
                className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-brand-500 active:bg-slate-50"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">
                      Commande n° {order.dailyNumber}
                      <span className="ml-2 text-sm font-normal text-slate-500">#{order.id.slice(0, 8)}</span>
                    </p>
                    <p className="mt-0.5 text-sm text-slate-600">
                      {fullDate.format(new Date(order.createdAt))} · {CHANNEL_LABELS[order.channel] ?? order.channel}
                    </p>
                    <p className="mt-1 truncate text-sm text-slate-600">
                      {order.lines.map((l) => `${l.quantity} × ${l.dishName}`).join(", ")}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="font-semibold text-slate-900">{tnd.format(order.total)} {order.currency}</span>
                    <Badge tone={stateTone(order.status)}>
                      {ORDER_STATUS_LABELS[order.status] ?? order.statusLabel}
                    </Badge>
                    <Badge tone={stateTone(order.paymentStatus)}>
                      {PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus}
                    </Badge>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5">
                    {PAYMENT_CHOICE_LABELS[order.paymentChoice] ?? order.paymentChoice}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5">
                    {order.lines.reduce((n, l) => n + l.quantity, 0)} article(s)
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5">Voir le détail →</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
