import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { PageHeader } from "@/components/ui/States";
import { apiGetClient, getPublicRestaurant, requireClientMe } from "@/lib/api-server";
import { CHANNEL_LABELS, PAYMENT_STATUS_LABELS, RESERVATION_STATUS_LABELS, stateTone } from "@/lib/labels";
import type { ClientOrder, ClientReservation } from "@/lib/types";

export const metadata: Metadata = { title: "Accueil" };

const tnd = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const shortDate = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** Raccourcis de l'espace client : on ouvre sur l'essentiel (commander, reserver, suivi). */
const SHORTCUTS = [
  { key: "menu", label: "Voir le menu", hint: "Les plats du jour, photos et prix", glyph: "🍽" },
  { key: "reserver", label: "Réserver une table", hint: "Choisissez votre créneau en direct", glyph: "📅" },
  { key: "commandes", label: "Mes commandes", hint: "Suivi et historique de vos commandes", glyph: "🧾" },
  { key: "compte", label: "Mon compte", hint: "Nom, téléphone et adresse", glyph: "👤" },
] as const;

const shortcutHref = (key: (typeof SHORTCUTS)[number]["key"], menuHref: string) =>
  key === "menu" ? menuHref : key === "reserver" ? "/reserver" : key === "commandes" ? "/client/commandes" : "/client/compte";

export default async function ClientHomePage() {
  const me = await requireClientMe();
  const restaurant = await getPublicRestaurant();
  const menuHref = restaurant?.slug ? `/m/${restaurant.slug}` : "/m/lejasmin";

  const [orders, reservations] = await Promise.all([
    apiGetClient<{ items: ClientOrder[]; total: number }>("/client/orders"),
    apiGetClient<{ items: ClientReservation[]; total: number }>("/client/reservations?scope=upcoming"),
  ]);

  const latestOrder = orders?.items[0];
  const nextReservation = reservations?.items[0];

  return (
    <>
      <PageHeader
        title={`Bonjour ${me.user.firstName}`}
        description={restaurant ? `${restaurant.name}${restaurant.address ? ` · ${restaurant.address}` : ""}` : "Votre espace client RestoStock"}
      />

      <section aria-labelledby="titre-raccourcis" className="mb-8">
        <h2 id="titre-raccourcis" className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Que souhaitez-vous faire ?</h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {SHORTCUTS.map((s) => (
            <li key={s.key}>
              <Link
                href={shortcutHref(s.key, menuHref)}
                className="flex h-full flex-col gap-1 rounded-xl border border-slate-200 bg-white p-4 hover:border-brand-500 active:bg-slate-50"
              >
                <span className="text-xl" aria-hidden="true">{s.glyph}</span>
                <span className="font-semibold text-slate-900">{s.label}</span>
                <span className="text-sm text-slate-600">{s.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="titre-commande" className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="titre-commande" className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Dernière commande</h2>
            <Link href="/client/commandes" className="text-sm font-semibold text-brand-700 hover:underline">Tout voir</Link>
          </div>
          {latestOrder ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">Commande n° {latestOrder.dailyNumber}</span>
                <Badge tone={stateTone(latestOrder.status)}>{latestOrder.statusLabel}</Badge>
                <Badge tone={stateTone(latestOrder.paymentStatus)}>{PAYMENT_STATUS_LABELS[latestOrder.paymentStatus] ?? latestOrder.paymentStatus}</Badge>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div><dt className="text-slate-500">Date</dt><dd className="text-slate-900">{shortDate.format(new Date(latestOrder.createdAt))}</dd></div>
                <div><dt className="text-slate-500">Total</dt><dd className="text-slate-900">{tnd.format(latestOrder.total)} {latestOrder.currency}</dd></div>
                <div><dt className="text-slate-500">Mode</dt><dd className="text-slate-900">{CHANNEL_LABELS[latestOrder.channel] ?? latestOrder.channel}</dd></div>
                <div><dt className="text-slate-500">Articles</dt><dd className="text-slate-900">{latestOrder.lines.reduce((n, l) => n + l.quantity, 0)}</dd></div>
              </dl>
              <Link
                href={`/client/commandes/${latestOrder.id}`}
                className="inline-flex min-h-11 items-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"
              >
                Voir le détail
              </Link>
            </div>
          ) : (
            <p className="text-sm text-slate-600">
              Aucune commande pour le moment.{" "}
              <Link href={menuHref} className="font-semibold text-brand-700 hover:underline">Commander maintenant</Link>
            </p>
          )}
        </section>

        <section aria-labelledby="titre-reservation" className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 id="titre-reservation" className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Prochaine réservation</h2>
            <Link href="/client/reservations" className="text-sm font-semibold text-brand-700 hover:underline">Tout voir</Link>
          </div>
          {nextReservation ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">{nextReservation.reference}</span>
                <Badge tone={stateTone(nextReservation.status)}>
                  {RESERVATION_STATUS_LABELS[nextReservation.status] ?? nextReservation.statusLabel}
                </Badge>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div><dt className="text-slate-500">Date</dt><dd className="text-slate-900">{nextReservation.date} à {nextReservation.time}</dd></div>
                <div><dt className="text-slate-500">Couverts</dt><dd className="text-slate-900">{nextReservation.guests}</dd></div>
                <div><dt className="text-slate-500">Au nom de</dt><dd className="text-slate-900">{nextReservation.name}</dd></div>
                <div><dt className="text-slate-500">Téléphone</dt><dd className="text-slate-900">{nextReservation.phone}</dd></div>
              </dl>
              <Link
                href="/client/reservations"
                className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Gérer mes réservations
              </Link>
            </div>
          ) : (
            <p className="text-sm text-slate-600">
              Aucune réservation à venir.{" "}
              <Link href="/reserver" className="font-semibold text-brand-700 hover:underline">Réserver une table</Link>
            </p>
          )}
        </section>
      </div>
    </>
  );
}
