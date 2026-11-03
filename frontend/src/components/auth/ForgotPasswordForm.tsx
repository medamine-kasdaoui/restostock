"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, ApiError, OFFLINE_MESSAGE } from "@/lib/api-client";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { Button, buttonClass } from "@/components/ui/Button";
import { Field, fieldA11y, inputClass } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Alert } from "@/components/ui/States";

const CONFIRMATION = "Si un compte correspond à cette adresse, un lien de réinitialisation vous sera envoyé par e-mail.";

/**
 * `scope` + `next` : d'ou vient l'utilisateur (espace client ou staff) et ou
 * revenir apres la connexion — le retour ne doit pas renvoyer un client vers
 * /connexion (espace equipe).
 */
export function ForgotPasswordForm({ scope = "staff", next }: { scope?: "client" | "staff"; next?: string }) {
  const loginHref = scope === "client"
    ? `/client/connexion${next && next !== "/client" ? `?next=${encodeURIComponent(next)}` : ""}`
    : "/connexion";
  const online = useOnlineStatus();
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const valid = email.trim().length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    setEmailError(valid ? undefined : "Saisissez une adresse e-mail valide.");
    if (!valid) return;
    setLoading(true);
    try {
      await api("/public/password-resets", { method: "POST", body: { email: email.trim() } });
      setSent(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setEmailError(err.fields.email);
      } else setError("Impossible d’envoyer la demande. Réessayez dans un instant.");
    } finally { setLoading(false); }
  }

  if (sent) return <div className="space-y-5">
    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700" aria-hidden="true"><Icon name="check" className="h-6 w-6" /></div>
    <Alert tone="success">{CONFIRMATION}</Alert>
    <p className="text-sm leading-relaxed text-slate-600">Vérifiez votre boîte de réception et vos courriers indésirables. Le lien reçu est personnel et valable pour une durée limitée.</p>
    <Link href={loginHref} className={buttonClass("secondary", "w-full")}>Retour à la connexion</Link>
    <button type="button" onClick={() => { setSent(false); setEmail(""); }} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg text-sm font-semibold text-brand-700 hover:bg-brand-50">Utiliser une autre adresse</button>
  </div>;

  return <form onSubmit={submit} noValidate className="space-y-4">
    {!online && <Alert tone="warning">{OFFLINE_MESSAGE}</Alert>}
    {error && <Alert tone="error">{error}</Alert>}
    <Field id="recovery-email" label="Adresse e-mail du compte" required error={emailError} hint="Utilisez l’adresse avec laquelle vous vous connectez à RestoStock.">
      <input {...fieldA11y("recovery-email", emailError, "hint")} type="email" inputMode="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} maxLength={160} className={inputClass} required />
    </Field>
    <Button type="submit" loading={loading} disabled={!online} className="w-full">Recevoir un lien de réinitialisation</Button>
    <Link href={loginHref} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg text-sm font-semibold text-brand-700 hover:bg-brand-50">Retour à la connexion</Link>
  </form>;
}
