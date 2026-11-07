import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Alert, PageHeader } from "@/components/ui/States";
import { apiGetClient } from "@/lib/api-server";
import {
  CHANNEL_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_CHOICE_LABELS,
  PAYMENT_STATUS_LABELS,
  stateTone,
} from "@/lib/labels";
import type { ClientOrder } from "@/lib/types";

export const metadata: Metadata = { title: "Détail de la commande" };

const tnd = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const fullDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" });
const shortTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });

/** Detail d'UNE commande du client : 404 (jamais 403) si elle n'est pas la sienne. */
export default async function OrderDetailPage({ params }: PageProps<"/client/commandes/[id]">) {
  const { id } = await params;
  const data = await apiGetClient<{ order: ClientOrder } | null>(`/client/orders/${encodeURIComponent(id)}`);
  if (!data?.order) notFound();
  const order = data.order;

  const paid = order.payments.reduce((sum, p) => sum + p.amount, 0);

  return (
    <>
      <PageHeader
        title={`Commande n° ${order.dailyNumber}`}
        description={`${fullDate.format(new Date(order.createdAt))} · ${CHANNEL_LABELS[order.channel] ?? order.channel}`}
        actions={
          <Link
            href="/client/commandes"
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Retour à mes commandes
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Statuts */}
          <section aria-labelledby="titre-statuts" className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 id="titre-statuts" className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Suivi</h2>
            <div className="flex flex-wrap gap-2">
              <Badge tone={stateTone(order.status)}>
                Commande : {ORDER_STATUS_LABELS[order.status] ?? order.statusLabel}
              </Badge>
              <Badge tone={stateTone(order.paymentStatus)}>
                Paiement : {PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus}
              </Badge>
              <Badge tone="neutral">{PAYMENT_CHOICE_LABELS[order.paymentChoice] ?? order.paymentChoice}</Badge>
            </div>

            {order.paymentStatus === "DUE" && (
              <Alert tone="warning">
                Ce règlement est attendu à la livraison ou au comptoir ({tnd.format(order.total)} {order.currency}).
              </Alert>
            )}

            {order.events.length > 0 && (
              <ol className="mt-4 space-y-2 border-l-2 border-slate-100 pl-4">
                {order.events.map((event, i) => (
                  <li key={`${event.toStatus}-${i}`} className="relative text-sm">
                    <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-600" aria-hidden="true" />
                    <span className="font-medium text-slate-900">
                      {ORDER_STATUS_LABELS[event.toStatus] ?? event.toStatus}
                    </span>
                    <span className="text-slate-500"> · {shortTime.format(new Date(event.createdAt))}</span>
                    {event.reason && <span className="block text-slate-600">{event.reason}</span>}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* Articles */}
          <section aria-labelledby="titre-articles" className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 id="titre-articles" className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Articles</h2>
            <ul className="divide-y divide-slate-100">
              {order.lines.map((line) => (
                <li key={line.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">
                      {line.quantity} × {line.dishName}
                    </p>
                    {line.options.length > 0 && (
                      <p className="text-sm text-slate-600">
                        {line.options.map((o) => `${o.type === "EXTRA" ? "+" : "−"} ${o.label}`).join(" · ")}
                      </p>
                    )}
                    {line.notes && <p className="text-sm italic text-slate-600">« {line.notes} »</p>}
                    <p className="text-sm text-slate-500">{tnd.format(line.unitPrice)} {order.currency} / unité</p>
                  </div>
                  <span className="shrink-0 font-semibold text-slate-900">{tnd.format(line.lineTotal)} {order.currency}</span>
                </li>
              ))}
            </ul>
          </section>

          {order.customerNote && (
            <section aria-labelledby="titre-note" className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 id="titre-note" className="mb-2 text-sm font-semibold tracking-wide text-slate-500 uppercase">Instructions spéciales</h2>
              <p className="text-sm text-slate-700">{order.customerNote}</p>
            </section>
          )}
        </div>

        {/* Récapitulatif */}
        <aside aria-labelledby="titre-total" className="h-fit rounded-xl border border-slate-200 bg-white p-4 lg:sticky lg:top-24">
          <h2 id="titre-total" className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Récapitulatif</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-600">Sous-total</dt><dd className="text-slate-900">{tnd.format(order.subtotal)} {order.currency}</dd></div>
            <div className="flex justify-between">
              <dt className="text-slate-600">Frais de livraison</dt>
              <dd className="text-slate-900">{order.deliveryFee > 0 ? `${tnd.format(order.deliveryFee)} ${order.currency}` : "Offerts"}</dd>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
              <dt className="text-slate-900">Total</dt><dd className="text-slate-900">{tnd.format(order.total)} {order.currency}</dd>
            </div>
            <div className="flex justify-between text-sm">
              <dt className="text-slate-600">Déjà réglé</dt><dd className="text-slate-900">{tnd.format(paid)} {order.currency}</dd>
            </div>
            {order.remainingAmount > 0 && (
              <div className="flex justify-between text-sm font-semibold">
                <dt className="text-slate-700">Reste dû</dt>
                <dd className="text-red-700">{tnd.format(order.remainingAmount)} {order.currency}</dd>
              </div>
            )}
          </dl>

          <dl className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-sm">
            <div><dt className="text-slate-500">Au nom de</dt><dd className="text-slate-900">{order.customerName ?? "—"}</dd></div>
            {order.customerPhone && <div><dt className="text-slate-500">Téléphone</dt><dd className="text-slate-900">{order.customerPhone}</dd></div>}
            {order.tableLabel && <div><dt className="text-slate-500">Table</dt><dd className="text-slate-900">{order.tableLabel}</dd></div>}
            {order.delivery && <div><dt className="text-slate-500">Adresse de livraison</dt><dd className="text-slate-900">{order.delivery.address}</dd></div>}
          </dl>
        </aside>
      </div>
    </>
  );
}
