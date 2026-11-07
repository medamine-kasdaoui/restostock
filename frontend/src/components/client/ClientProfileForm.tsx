"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api-client";
import type { ClientProfile } from "@/lib/types";
import { Button } from "../ui/Button";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Alert } from "../ui/States";

const PHONE = /^\+?[0-9 ]{8,20}$/;

/**
 * Mise a jour du profil client (nom, telephone, adresse).
 * L'e-mail est en lecture seule : il identifie le compte et change par un
 * parcours dedie (jamais via ce formulaire).
 */
export function ClientProfileForm({ profile }: { profile: ClientProfile }) {
  const router = useRouter();
  const [firstName, setFirstName] = useState(profile.firstName);
  const [lastName, setLastName] = useState(profile.lastName);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [address, setAddress] = useState(profile.address ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);

    const local: Record<string, string> = {};
    if (!firstName.trim()) local.firstName = "Indiquez votre prénom.";
    if (!lastName.trim()) local.lastName = "Indiquez votre nom.";
    if (phone.trim() && !PHONE.test(phone.trim())) local.phone = "Numéro invalide (chiffres et espaces, 8 à 20).";
    if (address.length > 255) local.address = "Adresse trop longue (255 caractères max).";
    setErrors(local);
    if (Object.keys(local).length > 0) return;

    setLoading(true);
    try {
      await api<ClientProfile>("/client/profile", {
        method: "PATCH",
        body: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          ...(address.trim() ? { address: address.trim() } : {}),
        },
      });
      setMessage({ tone: "success", text: "Vos informations ont été mises à jour." });
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ tone: "error", text: err.message });
      } else {
        setMessage({ tone: "error", text: "Une erreur inattendue est survenue." });
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      <Field id="email" label="Adresse e-mail" hint="Votre identifiant de connexion (non modifiable ici).">
        <input id="email" type="email" className={`${inputClass} bg-slate-100`} value={profile.email} readOnly disabled />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="firstName" label="Prénom" error={errors.firstName} required>
          <input
            {...fieldA11y("firstName", errors.firstName)}
            type="text"
            autoComplete="given-name"
            className={inputClass}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            required
          />
        </Field>
        <Field id="lastName" label="Nom" error={errors.lastName} required>
          <input
            {...fieldA11y("lastName", errors.lastName)}
            type="text"
            autoComplete="family-name"
            className={inputClass}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            required
          />
        </Field>
      </div>

      <Field id="phone" label="Téléphone" error={errors.phone} hint="Prévenu de l'état de vos commandes et réservations.">
        <input
          {...fieldA11y("phone", errors.phone, errors.phone ? undefined : "Prévenu de l'état de vos commandes et réservations.")}
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          className={inputClass}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </Field>

      <Field id="address" label="Adresse de livraison" error={errors.address} hint="Pré-remplie à chaque commande en livraison.">
        <input
          {...fieldA11y("address", errors.address, errors.address ? undefined : "Pré-remplie à chaque commande en livraison.")}
          type="text"
          autoComplete="street-address"
          className={inputClass}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </Field>

      <div className="flex justify-end">
        <Button type="submit" loading={loading}>
          Enregistrer
        </Button>
      </div>
    </form>
  );
}
