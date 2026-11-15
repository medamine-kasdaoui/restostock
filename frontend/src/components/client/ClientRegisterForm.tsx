"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { clearPrivateOfflineCache } from "@/lib/pwa-cache";
import { api, ApiError, OFFLINE_MESSAGE } from "@/lib/api-client";
import { safeNextPath } from "@/lib/safe-next-path";
import type { MeResponse } from "@/lib/types";
import { Button } from "../ui/Button";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { Alert } from "../ui/States";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9 ]{8,20}$/;

/**
 * Inscription d'un client (table users existante, accountType CLIENT).
 * Le serveur applique la meme regle que l'app equipe : 10 caracteres mini,
 * au moins une lettre et un chiffre. La verification cote navigateur sert
 * uniquement a eviter un aller-retour inutile.
 */
export function ClientRegisterForm({ next }: { next: string }) {
  const router = useRouter();
  const online = useOnlineStatus();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);

    const local: Record<string, string> = {};
    if (!firstName.trim()) local.firstName = "Indiquez votre prénom.";
    if (!lastName.trim()) local.lastName = "Indiquez votre nom.";
    if (!EMAIL.test(email.trim())) local.email = "Saisissez une adresse e-mail valide.";
    if (phone.trim() && !PHONE.test(phone.trim())) local.phone = "Numéro invalide (chiffres et espaces, 8 à 20).";
    if (password.length < 10) local.password = "Le mot de passe doit contenir au moins 10 caractères.";
    else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) local.password = "Ajoutez au moins une lettre et un chiffre.";
    setErrors(local);
    if (Object.keys(local).length > 0) return;

    setLoading(true);
    try {
      await api<MeResponse>("/public/customers/register", {
        method: "POST",
        body: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim().toLowerCase(),
          password,
          ...(phone.trim() ? { phone: phone.trim() } : {}),
        },
      });
      await clearPrivateOfflineCache();
      router.replace(safeNextPath(next, "/client"));
      router.refresh();
    } catch (err) {
      setLoading(false);
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage(err.message);
      } else {
        setMessage("Une erreur inattendue est survenue.");
      }
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {!online && <Alert tone="warning">{OFFLINE_MESSAGE}</Alert>}
      {message && <Alert tone="error">{message}</Alert>}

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

      <Field id="email" label="Adresse e-mail" error={errors.email} required>
        <input
          {...fieldA11y("email", errors.email)}
          type="email"
          autoComplete="username"
          inputMode="email"
          className={inputClass}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </Field>

      <Field id="phone" label="Téléphone" error={errors.phone} hint="Pour vous prévenir de l'état de votre commande.">
        <input
          {...fieldA11y("phone", errors.phone, errors.phone ? undefined : "Pour vous prévenir de l'état de votre commande.")}
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          className={inputClass}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </Field>

      <Field
        id="password"
        label="Mot de passe"
        error={errors.password}
        hint="10 caractères minimum, avec une lettre et un chiffre."
        required
      >
        <div className="relative">
          <input
            {...fieldA11y("password", errors.password, errors.password ? undefined : "10 caractères minimum, avec une lettre et un chiffre.")}
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            className={`${inputClass} pr-12`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-800"
            aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          >
            <Icon name={showPassword ? "eyeOff" : "eye"} />
          </button>
        </div>
      </Field>

      <Button type="submit" loading={loading} disabled={!online} className="w-full">
        Créer mon compte
      </Button>

      <p className="border-t border-slate-200 pt-4 text-center text-sm text-slate-600">
        Vous avez déjà un compte ?{" "}
        <Link
          href={`/client/connexion${next !== "/client" ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="font-semibold text-brand-700 hover:underline"
        >
          Se connecter
        </Link>
      </p>
    </form>
  );
}
