"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, ApiError, OFFLINE_MESSAGE } from "@/lib/api-client";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { Button, buttonClass } from "../ui/Button";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { Alert } from "../ui/States";
import { passwordProblems } from "./ChangePasswordForm";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9 ]{8,20}$/;

type PaymentMethod = "CASH" | "ONLINE";

const empty = {
  name: "",
  activity: "",
  phone: "",
  contactEmail: "",
  address: "",
  deliveryZones: "",
  firstName: "",
  lastName: "",
  email: "",
  ownerPhone: "",
  password: "",
  confirm: "",
};

/**
 * Inscription publique d'un fournisseur (B2B-01). Le compte est cree "en attente" :
 * la connexion n'est possible qu'apres validation par l'administrateur.
 */
export function SupplierRegistrationForm() {
  const online = useOnlineStatus();
  const [v, setV] = useState(empty);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const toggle = (m: PaymentMethod) => setMethods((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));

  function validate() {
    const e: Record<string, string> = {};
    if (v.name.trim().length < 2) e.name = "Le nom de l'entreprise est obligatoire.";
    if (v.activity.trim().length < 2) e.activity = "Précisez votre activité (ex. boucher, fromager).";
    if (!PHONE.test(v.phone.trim())) e.phone = "Numéro invalide (chiffres et espaces, 8 à 20).";
    if (v.contactEmail.trim() && !EMAIL.test(v.contactEmail.trim())) e.contactEmail = "Adresse e-mail invalide.";
    if (v.address.trim().length < 5) e.address = "L'adresse est obligatoire.";
    if (v.deliveryZones.trim().length < 2) e.deliveryZones = "Indiquez les zones que vous livrez.";
    if (methods.length === 0) e.paymentMethods = "Choisissez au moins un mode de paiement.";
    if (!v.firstName.trim()) e["owner.firstName"] = "Le prénom est obligatoire.";
    if (!v.lastName.trim()) e["owner.lastName"] = "Le nom est obligatoire.";
    if (!EMAIL.test(v.email.trim())) e["owner.email"] = "Adresse e-mail invalide.";
    if (v.ownerPhone.trim() && !PHONE.test(v.ownerPhone.trim())) e["owner.phone"] = "Numéro invalide (chiffres et espaces, 8 à 20).";
    const pw = passwordProblems(v.password);
    if (pw) e["owner.password"] = pw;
    if (v.password !== v.confirm) e.confirm = "Les deux mots de passe ne correspondent pas.";
    return e;
  }

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    setMessage(null);
    const local = validate();
    setErrors(local);
    if (Object.keys(local).length) {
      setMessage("Certains champs sont invalides.");
      return;
    }
    setLoading(true);
    try {
      const res = await api<{ message: string }>("/public/supplier-registrations", {
        method: "POST",
        body: {
          name: v.name,
          activity: v.activity,
          phone: v.phone,
          contactEmail: v.contactEmail || undefined,
          address: v.address,
          deliveryZones: v.deliveryZones,
          paymentMethods: methods,
          owner: { firstName: v.firstName, lastName: v.lastName, email: v.email, phone: v.ownerPhone || undefined, password: v.password },
        },
      });
      setDone(res.message);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage(err.message);
      }
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-4">
        <Alert tone="success">{done}</Alert>
        <p className="text-sm text-slate-700">
          L&apos;administrateur de RestoStock va vérifier votre profil. Vous pourrez ensuite vous connecter avec
          l&apos;adresse <strong>{v.email.trim().toLowerCase()}</strong> et le mot de passe que vous avez choisi.
        </p>
        <Link href="/connexion" className={buttonClass("primary")}>Retour à la connexion</Link>
      </div>
    );
  }

  const err = (k: string) => errors[k];
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {!online && <Alert tone="warning">{OFFLINE_MESSAGE}</Alert>}
      {message && <Alert tone="error">{message}</Alert>}

      <fieldset className="space-y-4">
        <legend className="text-base font-semibold text-slate-900">Votre entreprise</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="name" label="Nom de l'entreprise" error={err("name")} required>
            <input {...fieldA11y("name", err("name"))} className={inputClass} value={v.name} onChange={set("name")} maxLength={120} autoComplete="organization" />
          </Field>
          <Field id="activity" label="Activité" error={err("activity")} hint="Ex. boucher, fromager, maraîcher, grossiste" required>
            <input {...fieldA11y("activity", err("activity"), "hint")} className={inputClass} value={v.activity} onChange={set("activity")} maxLength={120} />
          </Field>
          <Field id="phone" label="Téléphone" error={err("phone")} required>
            <input {...fieldA11y("phone", err("phone"))} type="tel" inputMode="tel" className={inputClass} value={v.phone} onChange={set("phone")} maxLength={20} />
          </Field>
          <Field id="contactEmail" label="E-mail de contact" error={err("contactEmail")} hint="Facultatif">
            <input {...fieldA11y("contactEmail", err("contactEmail"), "hint")} type="email" inputMode="email" className={inputClass} value={v.contactEmail} onChange={set("contactEmail")} maxLength={160} />
          </Field>
          <div className="sm:col-span-2">
            <Field id="address" label="Adresse" error={err("address")} required>
              <input {...fieldA11y("address", err("address"))} className={inputClass} value={v.address} onChange={set("address")} maxLength={255} autoComplete="street-address" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field id="deliveryZones" label="Zones desservies" error={err("deliveryZones")} hint="Villes ou quartiers que vous livrez, séparés par des virgules." required>
              <input {...fieldA11y("deliveryZones", err("deliveryZones"), "hint")} className={inputClass} value={v.deliveryZones} onChange={set("deliveryZones")} maxLength={255} />
            </Field>
          </div>
        </div>
        <div>
          <p className="text-sm font-medium text-slate-800">
            Modes de paiement acceptés <span className="text-red-700" aria-hidden="true">*</span>
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(["CASH", "ONLINE"] as const).map((m) => (
              <label key={m} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3">
                <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={methods.includes(m)} onChange={() => toggle(m)} />
                <span className="text-sm">{PAYMENT_METHOD_LABELS[m]}</span>
              </label>
            ))}
          </div>
          {err("paymentMethods") && <p className="mt-1 text-sm text-red-700" role="alert">{err("paymentMethods")}</p>}
        </div>
      </fieldset>

      <fieldset className="space-y-4 border-t border-slate-200 pt-6">
        <legend className="text-base font-semibold text-slate-900">Votre compte</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="owner-firstName" label="Prénom" error={err("owner.firstName")} required>
            <input {...fieldA11y("owner-firstName", err("owner.firstName"))} className={inputClass} value={v.firstName} onChange={set("firstName")} maxLength={80} autoComplete="given-name" />
          </Field>
          <Field id="owner-lastName" label="Nom" error={err("owner.lastName")} required>
            <input {...fieldA11y("owner-lastName", err("owner.lastName"))} className={inputClass} value={v.lastName} onChange={set("lastName")} maxLength={80} autoComplete="family-name" />
          </Field>
          <Field id="owner-email" label="Adresse e-mail (identifiant de connexion)" error={err("owner.email")} required>
            <input {...fieldA11y("owner-email", err("owner.email"))} type="email" inputMode="email" className={inputClass} value={v.email} onChange={set("email")} maxLength={160} autoComplete="email" />
          </Field>
          <Field id="owner-phone" label="Téléphone personnel" error={err("owner.phone")} hint="Facultatif">
            <input {...fieldA11y("owner-phone", err("owner.phone"), "hint")} type="tel" inputMode="tel" className={inputClass} value={v.ownerPhone} onChange={set("ownerPhone")} maxLength={20} />
          </Field>
          <Field id="owner-password" label="Mot de passe" error={err("owner.password")} hint="10 caractères minimum, avec au moins une lettre et un chiffre." required>
            <input {...fieldA11y("owner-password", err("owner.password"), "hint")} type="password" className={inputClass} value={v.password} onChange={set("password")} maxLength={72} autoComplete="new-password" />
          </Field>
          <Field id="confirm" label="Confirmer le mot de passe" error={err("confirm")} required>
            <input {...fieldA11y("confirm", err("confirm"))} type="password" className={inputClass} value={v.confirm} onChange={set("confirm")} maxLength={72} autoComplete="new-password" />
          </Field>
        </div>
      </fieldset>

      <Alert tone="info">
        Votre compte sera <strong>en attente</strong> jusqu&apos;à sa validation par l&apos;administrateur de RestoStock.
      </Alert>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Link href="/connexion" className={buttonClass("secondary")}>J&apos;ai déjà un compte</Link>
        <Button type="submit" loading={loading} disabled={!online}>
          {!loading && <Icon name="check" className="h-4 w-4" />}
          Envoyer ma demande
        </Button>
      </div>
    </form>
  );
}
