"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api-client";
import type { AvailabilityResponse, ClientReservation } from "@/lib/types";
import { Button } from "../ui/Button";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Alert } from "../ui/States";

const PHONE = /^\+?[0-9 ]{8,20}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Date AAAA-MM-JJ dans le fuseau du restaurant (cote serveur : Africa/Tunis). */
function todayInTz(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function formatDateFr(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

interface Props {
  slug: string | null;
  prefillName: string;
  prefillPhone: string;
  /** Date par defaut (demain) : le serveur refuse les dates passees. */
  initialDate?: string;
}

/**
 * Formulaire de reservation. La DISPONIBILITE vient exclusivement de l'API
 * (capacite reelle - reserves, calculee serveur) : on ne choisit que dans les
 * creneaux retournes, et le serveur re-verifie tout a l'envoi.
 */
export function ReservationForm({ slug, prefillName, prefillPhone, initialDate }: Props) {
  const router = useRouter();
  const [date, setDate] = useState(() => initialDate ?? "");
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);

  const [name, setName] = useState(prefillName);
  const [phone, setPhone] = useState(prefillPhone);
  const [time, setTime] = useState("");
  const [guests, setGuests] = useState(2);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [confirmed, setConfirmed] = useState<ClientReservation | null>(null);
  const [loading, setLoading] = useState(false);

  const loadSlots = useCallback(async (day: string) => {
    if (!DATE_RE.test(day) || !slug) return;
    setLoadingSlots(true);
    setSlotsError(null);
    setTime("");
    try {
      const data = await api<AvailabilityResponse>(`/public/restaurants/${encodeURIComponent(slug)}/availability?date=${day}`);
      setAvailability(data);
      if (!data.open) setSlotsError("Le restaurant est fermé à cette date.");
      else if (data.slots.filter((s) => s.available).length === 0) setSlotsError("Aucun créneau disponible à cette date.");
    } catch (err) {
      setAvailability(null);
      setSlotsError(err instanceof ApiError ? err.message : "Impossible de charger les créneaux.");
    } finally {
      setLoadingSlots(false);
    }
  }, [slug]);

  useEffect(() => {
    if (date) void loadSlots(date);
  }, [date, loadSlots]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);

    const local: Record<string, string> = {};
    if (!name.trim()) local.name = "Indiquez le nom de la réservation.";
    if (!phone.trim() || !PHONE.test(phone.trim())) local.phone = "Numéro invalide (chiffres et espaces, 8 à 20).";
    if (!DATE_RE.test(date)) local.date = "Choisissez une date.";
    if (!time) local.time = "Choisissez un horaire parmi ceux proposés.";
    if (!Number.isInteger(guests) || guests < 1) local.guests = "Au moins 1 couvert.";
    setErrors(local);
    if (Object.keys(local).length > 0) return;

    setLoading(true);
    try {
      const created = await api<ClientReservation>(
        `/client/reservations${slug ? `?r=${encodeURIComponent(slug)}` : ""}`,
        { method: "POST", body: { name: name.trim(), phone: phone.trim(), date, time, guests, ...(note.trim() ? { note: note.trim() } : {}) } },
      );
      setConfirmed(created);
      setMessage(null);
      router.refresh();
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Une erreur inattendue est survenue.",
      });
      // La capacite a pu changer : on recharge les creneaux pour refleter la realite.
      void loadSlots(date);
    } finally {
      setLoading(false);
    }
  }

  if (confirmed) {
    return (
      <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5">
        <h2 className="text-lg font-bold text-emerald-900">Demande envoyée</h2>
        <dl className="grid gap-2 text-sm text-emerald-900 sm:grid-cols-2">
          <div><dt className="font-semibold">Référence</dt><dd>{confirmed.reference}</dd></div>
          <div><dt className="font-semibold">Date</dt><dd>{formatDateFr(confirmed.date)} à {confirmed.time}</dd></div>
          <div><dt className="font-semibold">Couverts</dt><dd>{confirmed.guests}</dd></div>
          <div><dt className="font-semibold">Statut</dt><dd>{confirmed.statusLabel}</dd></div>
          {confirmed.tables.length > 0 && (
            <div className="sm:col-span-2"><dt className="font-semibold">Tables réservées</dt><dd>{confirmed.tables.join(", ")}</dd></div>
          )}
        </dl>
        <p className="text-sm text-emerald-900">
          Le restaurant confirme votre demande. Vous pouvez la suivre depuis « Mes réservations ».
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { setConfirmed(null); setTime(""); setNote(""); }}
            className="inline-flex min-h-11 items-center rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Faire une autre réservation
          </button>
          <button
            type="button"
            onClick={() => router.push("/client/reservations")}
            className="inline-flex min-h-11 items-center rounded-lg border border-emerald-300 px-4 text-sm font-semibold text-emerald-900 hover:bg-emerald-100"
          >
            Mes réservations
          </button>
        </div>
      </div>
    );
  }

  const min = todayInTz(availability?.timezone ?? "Africa/Tunis");
  const max = addDays(min, 90);

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="name" label="Nom de la réservation" error={errors.name} required>
          <input
            {...fieldA11y("name", errors.name)}
            type="text"
            autoComplete="name"
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </Field>
        <Field id="phone" label="Téléphone" error={errors.phone} required>
          <input
            {...fieldA11y("phone", errors.phone)}
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            className={inputClass}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="date" label="Date" error={errors.date} hint={`Du ${formatDateFr(min)} au ${formatDateFr(max)} (90 jours max).`} required>
          <input
            {...fieldA11y("date", errors.date, `Du ${formatDateFr(min)} au ${formatDateFr(max)} (90 jours max).`)}
            type="date"
            min={min}
            max={max}
            className={inputClass}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </Field>
        <Field id="guests" label="Nombre de couverts" error={errors.guests} required>
          <input
            {...fieldA11y("guests", errors.guests)}
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            className={inputClass}
            value={guests}
            onChange={(e) => setGuests(Number(e.target.value))}
            required
          />
        </Field>
      </div>

      {/* Creneaux : seule source = reponse du serveur. */}
      <fieldset aria-labelledby="titre-creneaux">
        <legend id="titre-creneaux" className="mb-1.5 text-sm font-medium text-slate-800">
          Créneau<span className="text-red-700"> *</span>
        </legend>
        {!date && <p className="text-sm text-slate-600">Choisissez d'abord une date pour voir les horaires disponibles.</p>}
        {date && loadingSlots && <p className="text-sm text-slate-600">Recherche des créneaux…</p>}
        {date && !loadingSlots && slotsError && <Alert tone="warning">{slotsError}</Alert>}
        {date && !loadingSlots && availability?.open && (
          <>
            <p className="mb-2 text-xs text-slate-600">
              {availability.capacity} couverts au total · disponibilité mise à jour en temps réel.
            </p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Choisir un créneau">
              {availability.slots.map((slot) => {
                const chosen = time === slot.time;
                const almostFull = slot.available && slot.remaining <= 4;
                return (
                  <button
                    key={slot.time}
                    type="button"
                    role="radio"
                    aria-checked={chosen}
                    disabled={!slot.available}
                    onClick={() => setTime(slot.time)}
                    className={`min-h-11 min-w-16 rounded-lg px-3 text-sm font-semibold transition-colors ${
                      chosen
                        ? "bg-brand-700 text-white"
                        : slot.available
                          ? "border border-slate-300 text-slate-800 hover:border-brand-500 hover:bg-brand-50"
                          : "cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400 line-through"
                    }`}
                    title={slot.available ? `${slot.remaining} couvert(s) restant(s)` : "Complet"}
                  >
                    <span className="block">{slot.time}</span>
                    <span className="block text-[11px] font-normal">
                      {slot.available ? (almostFull ? `${slot.remaining} rest.` : "libre") : "complet"}
                    </span>
                  </button>
                );
              })}
            </div>
            {errors.time && <p id="time-error" role="alert" className="mt-1.5 text-sm text-red-700">{errors.time}</p>}
          </>
        )}
      </fieldset>

      <Field id="note" label="Demandes particulières" hint="Facultatif : anniversaire, allergie, emplacement souhaité…">
        <textarea
          {...fieldA11y("note", undefined, "Facultatif : anniversaire, allergie, emplacement souhaité…")}
          rows={3}
          maxLength={500}
          className={`${inputClass} py-2`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={loading} disabled={!time || loadingSlots}>
          Envoyer ma demande
        </Button>
        <p className="text-xs text-slate-600">
          La disponibilité est vérifiée par le restaurant au moment de l'envoi.
        </p>
      </div>
    </form>
  );
}
