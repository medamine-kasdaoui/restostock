"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError, OFFLINE_MESSAGE } from "@/lib/api-client";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { Button, buttonClass } from "@/components/ui/Button";
import { Field, fieldA11y, inputClass } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Alert } from "@/components/ui/States";

type Status = "checking" | "valid" | "invalid" | "unavailable" | "complete";

function passwordError(value: string) {
  if (value.length < 10) return "Votre mot de passe doit contenir au moins 10 caractères.";
  if (new TextEncoder().encode(value).length > 72) return "Votre mot de passe ne doit pas dépasser 72 octets. Raccourcissez-le, notamment s’il contient des caractères accentués ou des emoji.";
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return "Ajoutez au moins une lettre et un chiffre.";
}

export function ResetPasswordForm({ token }: { token: string }) {
  const online = useOnlineStatus();
  const [status, setStatus] = useState<Status>("checking");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    api<{ valid: boolean }>(`/public/password-resets/${encodeURIComponent(token)}`).then(result => {
      if (active) setStatus(result.valid ? "valid" : "invalid");
    }).catch(err => {
      if (!active) return;
      const invalid = err instanceof ApiError && [400, 404, 410].includes(err.status);
      setStatus(invalid ? "invalid" : "unavailable");
      setError(invalid ? "Ce lien est invalide, a expiré ou a déjà été utilisé." : err instanceof ApiError ? err.message : "Le serveur est momentanément indisponible.");
    });
    return () => { active = false; };
  }, [token]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const local: Record<string, string> = {};
    const problem = passwordError(password);
    if (problem) local.newPassword = problem;
    if (password !== confirmation) local.confirmation = "Les deux mots de passe ne correspondent pas.";
    setErrors(local); setError("");
    if (Object.keys(local).length) return;
    setLoading(true);
    try {
      await api("/public/password-resets/confirm", { method: "POST", body: { token, newPassword: password } });
      setPassword(""); setConfirmation(""); setVisible(false); setStatus("complete");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message); setErrors(err.fields);
        if ([404, 410].includes(err.status)) setStatus("invalid");
      } else setError("La modification n’a pas pu être confirmée. Réessayez dans un instant.");
    } finally { setLoading(false); }
  }

  if (status === "checking") return <p role="status" className="py-4 text-sm text-slate-600">Vérification de votre lien…</p>;
  if (status === "invalid" || status === "unavailable") return <div className="space-y-4">
    <Alert tone={status === "invalid" ? "warning" : "error"}>{error || "Ce lien n’est plus disponible."}</Alert>
    {status === "unavailable" && <Button type="button" onClick={() => window.location.reload()} className="w-full">Réessayer</Button>}
    <Link href="/mot-de-passe-oublie" className={buttonClass("secondary", "w-full")}>Demander un nouveau lien</Link>
    <Link href="/connexion" className="inline-flex min-h-11 w-full items-center justify-center rounded-lg text-sm font-semibold text-brand-700 hover:bg-brand-50">Retour à la connexion</Link>
  </div>;
  if (status === "complete") return <div className="space-y-5">
    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700" aria-hidden="true"><Icon name="check" className="h-6 w-6" /></div>
    <Alert tone="success">Votre mot de passe a été réinitialisé.</Alert>
    <p className="text-sm leading-relaxed text-slate-600">Vos anciennes sessions ont été fermées. Connectez-vous avec votre nouveau mot de passe pour retrouver votre espace.</p>
    <Link href="/connexion" className={buttonClass("primary", "w-full")}>Me connecter</Link>
  </div>;

  return <form onSubmit={submit} noValidate className="space-y-4">
    {!online && <Alert tone="warning">{OFFLINE_MESSAGE}</Alert>}
    {error && <Alert tone="error">{error}</Alert>}
    <div className="flex justify-end"><button type="button" aria-pressed={visible} onClick={() => setVisible(value => !value)} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-xs font-semibold text-brand-700 hover:bg-brand-50"><Icon name={visible ? "eyeOff" : "eye"} className="h-4 w-4" />{visible ? "Masquer" : "Afficher"} les mots de passe</button></div>
    <Field id="reset-password" label="Nouveau mot de passe" required error={errors.newPassword} hint="10 caractères minimum, avec au moins une lettre et un chiffre.">
      <input {...fieldA11y("reset-password", errors.newPassword, "hint")} type={visible ? "text" : "password"} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} className={inputClass} required />
    </Field>
    <Field id="reset-confirmation" label="Confirmer le nouveau mot de passe" required error={errors.confirmation}>
      <input {...fieldA11y("reset-confirmation", errors.confirmation)} type={visible ? "text" : "password"} autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} className={inputClass} required />
    </Field>
    <Button type="submit" loading={loading} disabled={!online} className="w-full">Enregistrer mon nouveau mot de passe</Button>
  </form>;
}
