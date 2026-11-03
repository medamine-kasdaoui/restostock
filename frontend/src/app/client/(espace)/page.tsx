import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { PageHeader } from "@/components/ui/States";
import { apiGetClient, getPublicRestaurant, requireClientMe } from "@/lib/api-server";
import { CHANNEL_LABELS, PAYMENT_STATUS_LABELS, RESERVATION_STATUS_LABELS, stateTone } from "@/lib/labels";
import type { ClientOrder, ClientReservation } from "@/lib/types";

export const metadata: Metadata = { title: "Accueil" };

const tnd = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const shortDate = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short" });
const fullDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" });

/** Raccourcis de l'espace client */
const SHORTCUTS = [
  { key: "menu", label: "Voir le menu", hint: "Les plats du jour, photos et prix", glyph: "🍽" },
  { key: "reserver", label: "Réserver une table", hint: "Choisissez votre créneau en direct", glyph: "📅" },
  { key: "commandes", label: "Mes commandes", hint: "Suivi et historique de vos commandes", glyph: "🧾" },
  { key: "compte", label: "Mon compte", hint: "Nom, téléphone et adresse", glyph: "👤" },
] as const;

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

  const statusColors = {
    PAID: "bg-emerald-500",
    COMPLETED: "bg-emerald-500",
    DUE: "bg-red-500",
    PARTIAL: "bg-amber-500",
    PENDING: "bg-slate-500",
    CONFIRMED: "bg-slate-500",
    CANCELLED: "bg-red-500",
  };

  const statusLabels = {
    PAID: "Payée",
    COMPLETED: "Terminée",
    DUE: "Non payée",
    PARTIAL: "Partiellement payée",
    PENDING: "En attente",
    CONFIRMED: "Confirmée",
    CANCELLED: "Annulée",
  };

  return (
    <>
      <PageHeader
        title={`Bonjour ${me.user.firstName}`}
        description={restaurant ? `${restaurant.name}${restaurant.address ? ` · ${restaurant.address}` : ""}` : "Votre espace client RestoStock"}
      />
      <div className="mb-6 flex items-center gap-3 relative">
        <div className="flex-shrink-0">
          <div className="h-10 w-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400">
            <svg className="h-6 w-6 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
              <circle cx="10" cy="10" r="7"/>
              <line x1="2" y1="2" x2="22" y2="22"/>
            </svg>
          </div>
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Bonjour, ${me.user.firstName}</h1>
          <p className="text-slate-500">Bienvenue dans votre espace RestoStock</p>
        </div>
        <div className="absolute right-0 top-0 flex items-center gap-2 text-slate-400 text-xs">
          <span>RestoStock</span>
        </div>
      </div>

      <section aria-labelledby="titre-raccourchis" className="mb-8">
        <h2 id="titre-raccourchis" className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Que souhaitez-vous faire ?</h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 flex flex-col sm:flex-row">
          {SHORTCUTS.map((s) => (
            <li key={s.key} className="relative flex-1 flex flex-col items-center sm:items-start gap-2">
              <Link
                href={shortcutHref(s.key, menuHref)}
                className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-3 hover:border-brand-500 active:bg-slate-100 group cursor-pointer relative overflow-hidden"
                aria-label={s.label}
              >
                <span className="flex-0 text-xl mr-1 aria-hidden='true'">{s.glyph}</span>
                <div className="flex-1 min-w-0 text-center">
                  <span className="font-semibold text-slate-800 line-clamp-1">{s.label}</span>
                  <span className="text-sm text-slate-500 line-clamp-1">{s.hint}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Dernière commande */}
        <section aria-labelledby="titre-commande" className="rounded-3xl border border-slate-200 bg-slate-50/50 backdrop-blur-sm overflow-hidden hover:bg-slate-100/80 transition-all duration-300 shadow-sm shadow-slate-200/20">
          <div className="p-6">
            <p className="text-sm text-slate-500 mb-3">Dernière commande</p>
            <h3 className="text-xl font-bold text-slate-900 line-clamp-2">
              {latestOrder ? `Commande n°${latestOrder.dailyNumber}` : "Aucune commande"}
            </h3>
            {latestOrder ? (
              <p className="text-slate-500 mt-2 line-clamp-2">
                {shortDate.format(new Date(latestOrder.createdAt))} · {CHANNEL_LABELS[latestOrder.channel] ?? latestOrder.channel}
              </p>
            ) : (
              <p className="text-sm text-slate-600">
                Aucune commande pour le moment.{" "}
                <Link href="/m/lejasmin" className="font-semibold text-brand-700 hover:underline">Commander maintenant</Link>
              </p>
            )}
            {latestOrder ? (
              <div className="mt-4">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-slate-500">Total</dt><dd className="text-slate-900">{tnd.format(latestOrder.total)} {latestOrder.currency}</dd></div>
                  <div><dt className="text-slate-500">Mode</dt><dd className="text-slate-900">{CHANNEL_LABELS[latestOrder.channel] ?? latestOrder.channel}</dd></div>
                  <div><dt className="text-slate-500">Articles</dt><dd className="text-slate-900">{latestOrder.lines.reduce((n, l) => n + l.quantity, 0)}</dd></div>
                </dl>
                <Link
                  href={`/client/commandes/${latestOrder.id}`}
                  className="mt-2 inline-flex items-center gap-1 text-sm text-brand-600 underline hover:text-brand-700"
                >
                  Voir le détail
                </Link>
              </div>
            ) : (
              <div className="mt-3">
                <Link href="/m/lejasmin" className="inline-block mt-2 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-medium hover:bg-brand-700 transition-colors">
                  Commander maintenant
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* Prochaine réservation */}
        <section aria-labelledby="titre-reservation" className="rounded-3xl border border-slate-200 bg-slate-50/50 backdrop-blur-sm overflow-hidden hover:bg-slate-100/80 transition-all duration-300 shadow-sm shadow-slate-200/20">
          <div className="p-6">
            <p className="text-sm text-slate-500 mb-3">Prochaine réservation</p>
            {nextReservation ? (
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0">
                    <svg className="h-5 w-5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M8 21h8a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/>
                      <circle cx="9" cy="9" r="1"/>
                      <path d="M21 15l-5-5l5-5"/>
                    </svg>
                  </div>
                  <div>
                    <p className="font-medium text-slate-800">{nextReservation.name}</p>
                    <p className="text-slate-500 text-sm">
                      {nextReservation.date} à {nextReservation.time} · {nextReservation.guests} couverts
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex justify-between items-center">
                  <span className="text-sm text-slate-500">Référence</span>
                  <span className="font-medium text-slate-700">{nextReservation.reference}</span>
                </div>
                <Link
                  href="/client/reservations"
                  className="inline-flex items-center gap-1 text-sm text-brand-600 underline hover:text-brand-700"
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
          </div>
        </section>
      </div>
    </>
  );
}

function shortcutHref(key: (typeof SHORTCUTS)[number]["key"], menuHref: string) {
  if (key === "menu") return menuHref;
  if (key === "reserver") return "/reserver";
  if (key === "commandes") return "/client/commandes";
  return "/client/compte";
}