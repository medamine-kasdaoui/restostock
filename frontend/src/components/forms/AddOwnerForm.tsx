"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api-client";
import { Button } from "../ui/Button";
import { Alert } from "../ui/States";
import { AccountIdentityFields, emptyIdentity, validateIdentity, type IdentityValues } from "./AccountIdentityFields";

/** Ajout d'un responsable (patron ou fournisseur) : seul moyen d'attribuer ce role. */
export function AddOwnerForm({ organizationId, roleLabel }: { organizationId: string; roleLabel: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<IdentityValues>(emptyIdentity);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const local = validateIdentity(values);
    setErrors(local);
    if (Object.keys(local).length) return;
    setLoading(true);
    setMessage(null);
    try {
      await api(`/organizations/${organizationId}/owners`, { method: "POST", body: { ...values, phone: values.phone || undefined } });
      setMessage({ tone: "success", text: `Compte ${roleLabel.toLowerCase()} créé. Transmettez le mot de passe provisoire.` });
      setValues(emptyIdentity);
      setOpen(false);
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

  return (
    <div className="space-y-3">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      {open ? (
        <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-lg border border-slate-200 p-4">
          <AccountIdentityFields values={values} onChange={setValues} errors={errors} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={loading}>Créer le compte</Button>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Annuler</Button>
          </div>
        </form>
      ) : (
        <Button variant="secondary" onClick={() => setOpen(true)}>+ Ajouter un compte {roleLabel.toLowerCase()}</Button>
      )}
    </div>
  );
}
