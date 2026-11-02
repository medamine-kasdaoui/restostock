import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, PageHeader } from "@/components/ui/States";
import { apiGetClient } from "@/lib/api-server";
import { RESERVATION_STATUS_LABELS, stateTone } from "@/lib/labels";
import type { ClientReservation } from "@/lib/types";
import { CancelReservationButton } from "@/components/client/CancelReservationButton";

export const metadata: Metadata = { title: "Mes réservations" };

const fullDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "full" });

/** Reservations du client connecte : venir par defaut, avec annulation possible. */
export default async function MyReservationsPage({ searchParams }: PageProps<"/client/reservations">) {
  const { scope } = await searchParams;
  const active = scope === "past" ? "past" : "upcoming";
  const data = await apiGetClient<{ items: ClientReservation[]; total: number }>(
    `/client/reservations?scope=${active}`,
  );
  const reservations = data?.items ?? [];

  const tabs = [
    { key: "upcoming", label: "À venir" },
    { key: "past", label: "Passées" },
  ] as const;

  return (
    <>
      <PageHeader
        title="Mes réservations"
        description="Vos demandes de table et leur statut."
        actions={
          <Link
            href="/reserver"
            className="inline-flex min-h-11 items-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"
          >
            Nouvelle réservation
          </Link>
        }
      />

      <nav aria-label="Filtrer mes réservations" className="mb-4 flex gap-2">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={`/client/reservations${tab.key === "upcoming" ? "" : `?scope=${tab.key}`}`}
            aria-current={active === tab.key ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-semibold ${
              active === tab.key ? "bg-brand-700 text-white" : "border border-slate-300 text-slate-700 hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {reservations.length === 0 ? (
        <EmptyState
          title={active === "upcoming" ? "Aucune réservation à venir" : "Aucune réservation passée"}
          description={
            active === "upcoming"
              ? "Réservez une table : la disponibilité est calculée en temps réel par le restaurant."
              : "Vos anciennes réservations apparaîtront ici."
          }
          action={
            <Link href="/reserver" className="inline-flex min-h-11 items-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800">
              Réserver une table
            </Link>
          }
        />
      ) : (
        <ul className="space-y-3">
          {reservations.map((reservation) => {
            const closable = reservation.status === "PENDING" || reservation.status === "CONFIRMED";
            return (
              <li key={reservation.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">
                      {reservation.reference}
                      <span className="ml-2 text-sm font-normal text-slate-600">
                        {fullDate.format(new Date(`${reservation.date}T12:00:00`))} à {reservation.time}
                      </span>
                    </p>
                    <p className="mt-1 text-sm text-slate-600">
                      {reservation.guests} couvert(s) · {reservation.name} · {reservation.phone}
                    </p>
                    {reservation.tables.length > 0 && (
                      <p className="mt-0.5 text-sm text-slate-600">Tables : {reservation.tables.join(", ")}</p>
                    )}
                    {reservation.note && <p className="mt-1 text-sm italic text-slate-600">« {reservation.note} »</p>}
                    {reservation.statusReason && <p className="mt-1 text-sm text-slate-600">Motif : {reservation.statusReason}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <Badge tone={stateTone(reservation.status)}>
                      {RESERVATION_STATUS_LABELS[reservation.status] ?? reservation.statusLabel}
                    </Badge>
                    {closable && <CancelReservationButton id={reservation.id} reference={reservation.reference} />}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
