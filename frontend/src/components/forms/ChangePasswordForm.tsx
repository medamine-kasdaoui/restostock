"use client";

import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api-client";
import { Button } from "../ui/Button";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Alert } from "../ui/States";

/** Memes regles que le serveur (common/password-policy.ts), affichees a l'avance. */
export function passwordProblems(value: string): string | undefined {
  if (value.length < 10) return "Au moins 10 caractères.";
  if (value.length > 72) return "72 caractères au maximum.";
  if (!/[A-Za-z]/.test(value)) return "Au moins une lettre.";
  if (!/\d/.test(value)) return "Au moins un chiffre.";
  return undefined;
}

export function ChangePasswordForm({ forced = false }: { forced?: boolean }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const local: Record<string, string> = {};
    if (!current) local.currentPassword = "Saisissez votre mot de passe actuel.";
    const problem = passwordProblems(next);
    if (problem) local.newPassword = problem;
    if (next !== confirm) local.confirm = "Les deux mots de passe ne correspondent pas.";
    setErrors(local);
    if (Object.keys(local).length) return;

    setLoading(true);
    try {
      const res = await api<{ revokedSessions: number }>("/auth/change-password", {
        method: "POST",
        body: { currentPassword: current, newPassword: next },
      });
      setCurrent("");
      setNext("");
      setConfirm("");
      if (forced) {
        // Rechargement complet : le serveur recalcule la page d'accueil sans le blocage.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/");
        return;
      }
      setMessage({
        tone: "success",
        text:
          res.revokedSessions > 0
            ? `Mot de passe modifié. ${res.revokedSessions} autre(s) session(s) ont été fermées.`
            : "Mot de passe modifié.",
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ tone: "error", text: err.message });
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <Field id="currentPassword" label={forced ? "Mot de passe provisoire" : "Mot de passe actuel"} error={errors.currentPassword} required>
        <input {...fieldA11y("currentPassword", errors.currentPassword)} type="password" autoComplete="current-password" className={inputClass} value={current} onChange={(e) => setCurrent(e.target.value)} />
      </Field>
      <Field id="newPassword" label="Nouveau mot de passe" error={errors.newPassword} hint="10 caractères minimum, avec au moins une lettre et un chiffre." required>
        <input {...fieldA11y("newPassword", errors.newPassword, "hint")} type="password" autoComplete="new-password" className={inputClass} value={next} onChange={(e) => setNext(e.target.value)} />
      </Field>
      <Field id="confirm" label="Confirmer le nouveau mot de passe" error={errors.confirm} required>
        <input {...fieldA11y("confirm", errors.confirm)} type="password" autoComplete="new-password" className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      <Button type="submit" loading={loading} className="w-full sm:w-auto">
        Enregistrer le mot de passe
      </Button>
    </form>
  );
}
