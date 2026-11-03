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

/**
 * Connexion d'un CLIENT (espace client).
 * `next` = ou revenir apres l'authentification (chemin local valide, sinon
 * retour par defaut sur l'accueil client).
 */
export function ClientLoginForm({ next }: { next: string }) {
  const router = useRouter();
  const online = useOnlineStatus();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    // Verification immediate dans le navigateur (confort) ; le serveur reverifie tout.
    const local: Record<string, string> = {};
    if (!EMAIL.test(email.trim())) local.email = "Saisissez une adresse e-mail valide.";
    if (!password) local.password = "Saisissez votre mot de passe.";
    setErrors(local);
    if (Object.keys(local).length > 0) return;

    setLoading(true);
    try {
      const me = await api<MeResponse>("/auth/login", { method: "POST", body: { email: email.trim(), password } });
      await clearPrivateOfflineCache();
      // Un compte d'equipe connecte depuis ce formulaire repart vers SON espace.
      const target = me.user.accountType === "CLIENT" ? safeNextPath(next, "/client") : me.needsOrganizationChoice ? "/choisir-organisation" : "/accueil";
      router.replace(target);
      router.refresh();
    } catch (err) {
      setLoading(false);
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage(err.message);
      } else {
        setMessage("Une erreur inattendue est survenue.");
      }
      setPassword("");
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {!online && <Alert tone="warning">{OFFLINE_MESSAGE}</Alert>}
      {message && <Alert tone="error">{message}</Alert>}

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

      <Field id="password" label="Mot de passe" error={errors.password} required>
        <div className="relative">
          <input
            {...fieldA11y("password", errors.password)}
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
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

      <div className="flex justify-end">
        <Link
          href={`/mot-de-passe-oublie?scope=client${next !== "/client" ? `&next=${encodeURIComponent(next)}` : ""}`}
          className="inline-flex min-h-11 items-center rounded-lg px-1 text-sm font-semibold text-brand-700 hover:underline"
        >
          Mot de passe oublié ?
        </Link>
      </div>

      <Button type="submit" loading={loading} disabled={!online} className="w-full">
        Se connecter
      </Button>
    </form>
  );
}
