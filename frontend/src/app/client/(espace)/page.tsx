import type { Metadata } from "next";
import Link from "next/link";
import { apiGetClient, getPublicRestaurant, requireClientMe } from "@/lib/api-server";
import { CHANNEL_LABELS } from "@/lib/labels";
import type { ClientOrder, ClientReservation } from "@/lib/types";

export const metadata: Metadata = { title: "Accueil" };

const tnd = new Intl.NumberFormat("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const shortDate = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short" });

/**
 * Accueil de l'espace client — maquette RestoStock (vert) :
 * hero « Bonjour … 👋 », raccourcis a icone ronde, carte « Dernière
 * commande » avec bouton « Voir le détail ». La barre du bas fixe vient de
 * ClientShell (visible sur chaque ecran).
 */

/** Icones SVG au trait (aucune bibliotheque externe). */
const ICONS = {
  cart: "M3 3h2l1.2 9.6a2 2 0 0 0 2 1.7h6.9a2 2 0 0 0 2-1.55L18.4 6H6.2M10 20.5a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Zm6.5 0a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z",
  calendar: "M7 3v3M17 3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  queue: "M4 4h16v16H4V4Zm4 4h8v2H8V8Zm0 4h8v2H8v-2Zm0 4h5v2H8v-2Z",
  user: "M18 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  chevron: "m9 6 6 6-6 6",
  utensils: "M3 2v7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7",
  bag: "M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4ZM3 6h18M16 10a4 4 0 0 1-8 0",
  arrow: "M5 12h14M13 6l6 6-6 6",
} as const;

function Glyph({ path, className = "h-5 w-5" }: { path: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={path} />
    </svg>
  );
}

/** Raccourcis de l'espace client (icônes de la maquette). */
const SHORTCUTS = [
  { key: "menu", label: "Voir le menu", hint: "Les plats du jour, photos et prix", icon: ICONS.cart },
  { key: "reserver", label: "Réserver une table", hint: "Choisissez votre créneau en direct", icon: ICONS.calendar },
  { key: "commandes", label: "Mes commandes", hint: "Suivre l'historique de vos commandes", icon: ICONS.list },
  { key: "compte", label: "Mon compte", hint: "Nom, téléphone et adresse", icon: ICONS.user },
] as const;

/** Cloche de couvert decorative du hero (maquette). */
function ClocheIllustration({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" aria-hidden="true" className={className}>
      <path d="M18 84h84" stroke="currentColor" strokeWidth="5" strokeLinecap="round" opacity="0.55" />
      <path d="M26 79a34 34 0 0 1 68 0" fill="currentColor" opacity="0.18" />
      <path d="M26 79a34 34 0 0 1 68 0" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="60" cy="36" r="6" fill="currentColor" opacity="0.9" />
      <path d="M60 42v6" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M40 88h40" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" opacity="0.55" />
    </svg>
  );
}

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
  const shortcuts = restaurant?.slug ? [...SHORTCUTS, { key: "queue" as const, label: "Rejoindre la file", hint: "Prenez un numéro et suivez votre attente", icon: ICONS.queue }] : SHORTCUTS;

  return (
    <>
      {/* Hero « Bonjour … 👋 » */}
      <section className="relative mb-7 overflow-hidden rounded-3xl bg-gradient-to-br from-green-100 via-green-50 to-emerald-100 px-5 py-7 sm:px-8 sm:py-9">
        <span aria-hidden="true" className="absolute -right-12 -top-14 h-44 w-44 rounded-full bg-green-200/60" />
        <span aria-hidden="true" className="absolute -bottom-16 right-28 h-32 w-32 rounded-full bg-emerald-200/50" />
        <ClocheIllustration className="absolute right-5 top-1/2 hidden h-28 w-28 -translate-y-1/2 text-green-600 sm:block lg:h-32 lg:w-32" />
        <div className="relative max-w-xl">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Bonjour <span className="text-green-700">{me.user.firstName}</span> 👋
          </h1>
          <p className="mt-1.5 text-slate-600">Bienvenue dans votre espace RestoStock</p>
          <span aria-hidden="true" className="mt-3 block h-1.5 w-16 rounded-full bg-green-600" />
          {restaurant && (
            <p className="mt-3 text-sm font-medium text-green-800">
              {restaurant.name}
              {restaurant.address ? ` · ${restaurant.address}` : ""}
            </p>
          )}
        </div>
      </section>

      {/* Raccourcis */}
      <section aria-labelledby="titre-raccourcis" className="mb-7">
        <h2 id="titre-raccourcis" className="mb-4 flex items-center gap-2 text-lg font-bold text-slate-900">
          <Glyph path={ICONS.utensils} className="h-5 w-5 text-green-600" />
          Que souhaitez-vous faire ?
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {shortcuts.map((shortcut) => (
            <li key={shortcut.key}>
              <Link
                href={shortcutHref(shortcut.key, menuHref, restaurant?.slug ?? null)}
                className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-green-300 hover:shadow-md"
                aria-label={shortcut.label}
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-green-100 text-green-700 transition-colors group-hover:bg-green-600 group-hover:text-white">
                  <Glyph path={shortcut.icon} className="h-6 w-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-slate-900">{shortcut.label}</span>
                  <span className="mt-0.5 block text-sm text-slate-500">{shortcut.hint}</span>
                </span>
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-400 transition-colors group-hover:border-green-600 group-hover:bg-green-600 group-hover:text-white"
                >
                  <Glyph path={ICONS.chevron} className="h-4 w-4" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Dernière commande */}
        <section aria-labelledby="titre-commande" className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <Glyph path={ICONS.bag} className="pointer-events-none absolute -right-4 -top-4 h-24 w-24 text-green-100" />
          <p className="relative text-sm font-medium text-slate-500">Dernière commande</p>
          <h2 id="titre-commande" className="relative mt-1 text-2xl font-extrabold text-slate-900">
            {latestOrder ? `Commande n°${latestOrder.dailyNumber}` : "Aucune commande"}
          </h2>
          {latestOrder ? (
            <p className="relative mt-2 flex items-center gap-1.5 text-sm text-slate-500">
              <Glyph path={ICONS.calendar} className="h-4 w-4 text-green-600" />
              {shortDate.format(new Date(latestOrder.createdAt))} · {CHANNEL_LABELS[latestOrder.channel] ?? latestOrder.channel}
            </p>
          ) : (
            <p className="relative mt-2 text-sm text-slate-600">
              Aucune commande pour le moment.{" "}
              <Link href={menuHref} className="font-semibold text-brand-700 hover:underline">
                Commander maintenant
              </Link>
            </p>
          )}

          {latestOrder ? (
            <>
              <dl className="relative mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                <div>
                  <dt className="text-sm text-slate-500">Total</dt>
                  <dd className="mt-0.5 text-lg font-extrabold text-slate-900">
                    {tnd.format(latestOrder.total)} {latestOrder.currency}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-slate-500">Mode</dt>
                  <dd className="mt-0.5 flex items-center gap-1.5 font-semibold text-slate-800">
                    <Glyph path={ICONS.bag} className="h-4 w-4 text-green-600" />
                    {CHANNEL_LABELS[latestOrder.channel] ?? latestOrder.channel}
                  </dd>
                </div>
              </dl>
              <Link
                href={`/client/commandes/${latestOrder.id}`}
                className="relative mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-green-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-green-700 sm:w-auto"
              >
                Voir le détail
                <Glyph path={ICONS.arrow} className="h-4 w-4" />
              </Link>
            </>
          ) : (
            <Link
              href={menuHref}
              className="relative mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-green-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-green-700 sm:w-auto"
            >
              Commander maintenant
              <Glyph path={ICONS.arrow} className="h-4 w-4" />
            </Link>
          )}
        </section>

        {/* Prochaine réservation */}
        <section aria-labelledby="titre-reservation" className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <Glyph path={ICONS.calendar} className="pointer-events-none absolute -right-3 -top-3 h-24 w-24 text-green-100" />
          <p className="relative text-sm font-medium text-slate-500">Prochaine réservation</p>
          {nextReservation ? (
            <>
              <h2 id="titre-reservation" className="relative mt-1 text-2xl font-extrabold text-slate-900">
                {nextReservation.name}
              </h2>
              <p className="relative mt-2 flex items-center gap-1.5 text-sm text-slate-500">
                <Glyph path={ICONS.calendar} className="h-4 w-4 text-green-600" />
                {nextReservation.date} à {nextReservation.time} · {nextReservation.guests} couverts
              </p>
              <dl className="relative mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                <div>
                  <dt className="text-sm text-slate-500">Référence</dt>
                  <dd className="mt-0.5 font-semibold text-slate-800">{nextReservation.reference}</dd>
                </div>
              </dl>
              <Link
                href="/client/reservations"
                className="relative mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-green-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-green-700 sm:w-auto"
              >
                Gérer mes réservations
                <Glyph path={ICONS.arrow} className="h-4 w-4" />
              </Link>
            </>
          ) : (
            <>
              <h2 id="titre-reservation" className="relative mt-1 text-2xl font-extrabold text-slate-900">
                Aucune réservation
              </h2>
              <p className="relative mt-2 text-sm text-slate-600">
                Aucune réservation à venir.{" "}
                <Link href="/reserver" className="font-semibold text-brand-700 hover:underline">
                  Réserver une table
                </Link>
              </p>
              <Link
                href="/reserver"
                className="relative mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-green-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-green-700 sm:w-auto"
              >
                Réserver une table
                <Glyph path={ICONS.arrow} className="h-4 w-4" />
              </Link>
            </>
          )}
        </section>
      </div>
    </>
  );
}

function shortcutHref(key: (typeof SHORTCUTS)[number]["key"] | "queue", menuHref: string, restaurantSlug: string | null) {
  if (key === "queue" && restaurantSlug) return `/attente/${restaurantSlug}`;
  if (key === "menu") return menuHref;
  if (key === "reserver") return "/reserver";
  if (key === "commandes") return "/client/commandes";
  return "/client/compte";
}
