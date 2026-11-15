"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, ApiError } from "@/lib/api-client";
import { DAY_LABELS } from "@/lib/labels";
import type { OpeningHoursDay, RestaurantSettingsView } from "@/lib/types";
import { Button } from "../ui/Button";
import { Card, CardTitle } from "../ui/Card";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Alert } from "../ui/States";

interface Props {
  initial: RestaurantSettingsView;
  timezones: string[];
  currencies: string[];
}

export function SettingsForm({ initial, timezones, currencies }: Props) {
  const router = useRouter();
  const online = useOnlineStatus();
  const s = initial.settings;
  const [profile, setProfile] = useState({
    name: initial.organization.name,
    contactEmail: initial.organization.contactEmail ?? "",
    phone: initial.organization.phone ?? "",
    address: initial.organization.address ?? "",
  });
  const [timezone, setTimezone] = useState(s.timezone);
  const [currency, setCurrency] = useState(s.currency);
  const [decimals, setDecimals] = useState(String(s.currencyDecimals));
  const [hours, setHours] = useState<OpeningHoursDay[]>(s.openingHours);
  const [modes, setModes] = useState(s.serviceModes);
  const [deliveryFee, setDeliveryFee] = useState(s.deliveryFee);
  const [timeout, setTimeoutMinutes] = useState(String(s.pendingOrderTimeoutMinutes));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const setDay = (day: number, patch: Partial<OpeningHoursDay>) =>
    setHours((h) => h.map((d) => (d.day === day ? { ...d, ...patch } : d)));

  function validate() {
    const e: Record<string, string> = {};
    if (profile.name.trim().length < 2) e.name = "Le nom doit contenir au moins 2 caractères.";
    hours.forEach((d) => {
      if (!d.closed && d.open >= d.close) e[`openingHours.${d.day}`] = "La fermeture doit être après l'ouverture.";
    });
    if (!modes.onSite && !modes.takeaway && !modes.delivery) e.serviceModes = "Activez au moins un mode de service.";
    if (!/^\d{1,7}(\.\d{1,3})?$/.test(deliveryFee)) e.deliveryFee = "Montant invalide (ex. 4.500).";
    const t = Number(timeout);
    if (!Number.isInteger(t) || t < 1 || t > 240) e.pendingOrderTimeoutMinutes = "Entre 1 et 240 minutes.";
    return e;
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    setMessage(null);
    const local = validate();
    setErrors(local);
    if (Object.keys(local).length) {
      setMessage({ tone: "error", text: "Certains champs sont invalides." });
      return;
    }
    setLoading(true);
    try {
      await api("/settings", {
        method: "PUT",
        body: {
          ...profile,
          timezone,
          currency,
          currencyDecimals: Number(decimals),
          openingHours: hours,
          serviceModes: modes,
          deliveryFee,
          pendingOrderTimeoutMinutes: Number(timeout),
        },
      });
      setMessage({ tone: "success", text: "Paramètres enregistrés." });
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ tone: "error", text: err.message });
      }
    } finally {
      setLoading(false);
    }
  }

  const setP = (k: keyof typeof profile) => (e: React.ChangeEvent<HTMLInputElement>) => setProfile({ ...profile, [k]: e.target.value });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      <Card>
        <CardTitle>Restaurant</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="name" label="Nom" error={errors.name} required>
            <input {...fieldA11y("name", errors.name)} className={inputClass} value={profile.name} onChange={setP("name")} maxLength={120} />
          </Field>
          <Field id="phone" label="Téléphone" error={errors.phone}>
            <input {...fieldA11y("phone", errors.phone)} type="tel" className={inputClass} value={profile.phone} onChange={setP("phone")} maxLength={20} />
          </Field>
          <Field id="contactEmail" label="E-mail de contact" error={errors.contactEmail}>
            <input {...fieldA11y("contactEmail", errors.contactEmail)} type="email" className={inputClass} value={profile.contactEmail} onChange={setP("contactEmail")} maxLength={160} />
          </Field>
          <Field id="address" label="Adresse" error={errors.address}>
            <input {...fieldA11y("address", errors.address)} className={inputClass} value={profile.address} onChange={setP("address")} maxLength={255} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardTitle>Région et monnaie</CardTitle>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="timezone" label="Fuseau horaire" error={errors.timezone} hint="Pour l'affichage des dates et des horaires.">
            <select {...fieldA11y("timezone", errors.timezone, "hint")} className={inputClass} value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {timezones.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
            </select>
          </Field>
          <Field id="currency" label="Devise" error={errors.currency} hint="Une seule devise par restaurant.">
            <select {...fieldA11y("currency", errors.currency, "hint")} className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field id="currencyDecimals" label="Arrondi des montants" error={errors.currencyDecimals}>
            <select {...fieldA11y("currencyDecimals", errors.currencyDecimals)} className={inputClass} value={decimals} onChange={(e) => setDecimals(e.target.value)}>
              {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n} décimale{n > 1 ? "s" : ""}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      <Card>
        <CardTitle>Horaires d&apos;ouverture</CardTitle>
        {errors.openingHours && <p className="mb-2 text-sm text-red-700" role="alert">{errors.openingHours}</p>}
        <ul className="divide-y divide-slate-100">
          {hours.map((d) => {
            const err = errors[`openingHours.${d.day}`];
            return (
              <li key={d.day} className="grid grid-cols-[6rem_1fr] items-center gap-2 py-3 sm:grid-cols-[8rem_auto_1fr]">
                <span className="font-medium">{DAY_LABELS[d.day]}</span>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={d.closed} onChange={(e) => setDay(d.day, { closed: e.target.checked })} />
                  Fermé
                </label>
                {!d.closed && (
                  <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
                    <label className="sr-only" htmlFor={`open-${d.day}`}>Ouverture {DAY_LABELS[d.day]}</label>
                    <input id={`open-${d.day}`} type="time" className={inputClass} value={d.open} onChange={(e) => setDay(d.day, { open: e.target.value })} aria-invalid={err ? true : undefined} />
                    <span aria-hidden="true">–</span>
                    <label className="sr-only" htmlFor={`close-${d.day}`}>Fermeture {DAY_LABELS[d.day]}</label>
                    <input id={`close-${d.day}`} type="time" className={inputClass} value={d.close} onChange={(e) => setDay(d.day, { close: e.target.value })} aria-invalid={err ? true : undefined} />
                  </div>
                )}
                {err && <p className="col-span-full text-sm text-red-700" role="alert">{err}</p>}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card>
        <CardTitle>Service et commandes</CardTitle>
        <fieldset>
          <legend className="text-sm font-medium text-slate-800">Modes de service proposés</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {(
              [
                ["onSite", "Sur place"],
                ["takeaway", "À emporter"],
                ["delivery", "Livraison"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3">
                <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={modes[key]} onChange={(e) => setModes({ ...modes, [key]: e.target.checked })} />
                <span className="text-sm">{label}</span>
              </label>
            ))}
          </div>
          {errors.serviceModes && <p className="mt-1 text-sm text-red-700" role="alert">{errors.serviceModes}</p>}
        </fieldset>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field id="deliveryFee" label={`Frais de livraison fixes (${currency})`} error={errors.deliveryFee} hint={modes.delivery ? "Appliqués à chaque commande livrée." : "Utilisés seulement si la livraison est activée."}>
            <input {...fieldA11y("deliveryFee", errors.deliveryFee, "hint")} inputMode="decimal" className={inputClass} value={deliveryFee} onChange={(e) => setDeliveryFee(e.target.value.replace(",", "."))} />
          </Field>
          <Field id="pendingOrderTimeoutMinutes" label="Expiration d'une commande en attente (minutes)" error={errors.pendingOrderTimeoutMinutes} hint="Passé ce délai, une commande non confirmée libère le stock réservé.">
            <input {...fieldA11y("pendingOrderTimeoutMinutes", errors.pendingOrderTimeoutMinutes, "hint")} type="number" min={1} max={240} inputMode="numeric" className={inputClass} value={timeout} onChange={(e) => setTimeoutMinutes(e.target.value)} />
          </Field>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" loading={loading} disabled={!online}>Enregistrer les paramètres</Button>
      </div>
    </form>
  );
}
