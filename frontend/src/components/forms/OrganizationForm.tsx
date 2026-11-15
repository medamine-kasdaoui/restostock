"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, ApiError } from "@/lib/api-client";
import type { Organization, OrganizationType } from "@/lib/types";
import { Button, LinkButton } from "../ui/Button";
import { Card, CardTitle } from "../ui/Card";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Alert } from "../ui/States";
import { AccountIdentityFields, emptyIdentity, validateIdentity, type IdentityValues } from "./AccountIdentityFields";

interface Profile {
  name: string;
  activity: string;
  contactEmail: string;
  phone: string;
  address: string;
}

/** Creation (avec compte principal) ou modification du profil d'une organisation. */
export function OrganizationForm({ organization, defaultType = "RESTAURANT" }: { organization?: Organization; defaultType?: OrganizationType }) {
  const router = useRouter();
  const online = useOnlineStatus();
  const editing = !!organization;
  const [type, setType] = useState<OrganizationType>(organization?.type ?? defaultType);
  const [profile, setProfile] = useState<Profile>({
    name: organization?.name ?? "",
    activity: organization?.activity ?? "",
    contactEmail: organization?.contactEmail ?? "",
    phone: organization?.phone ?? "",
    address: organization?.address ?? "",
  });
  const [owner, setOwner] = useState<IdentityValues>(emptyIdentity);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const set = (k: keyof Profile) => (e: React.ChangeEvent<HTMLInputElement>) => setProfile({ ...profile, [k]: e.target.value });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const local: Record<string, string> = {};
    if (profile.name.trim().length < 2) local.name = "Le nom doit contenir au moins 2 caractères.";
    if (!editing) Object.assign(local, validateIdentity(owner, "owner."));
    setErrors(local);
    if (Object.keys(local).length) return;

    setLoading(true);
    try {
      if (editing) {
        await api(`/organizations/${organization.id}`, { method: "PATCH", body: profile });
        setMessage({ tone: "success", text: "Profil enregistré." });
        router.refresh();
      } else {
        const created = await api<Organization>("/organizations", {
          method: "POST",
          body: { ...profile, type, owner: { ...owner, phone: owner.phone || undefined } },
        });
        router.push(`/admin/organisations/${created.id}?cree=1`);
        router.refresh();
        return;
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ tone: "error", text: err.message });
      }
    }
    setLoading(false);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <Card>
        <CardTitle>Organisation</CardTitle>
        <div className="space-y-4">
          {!editing && (
            <fieldset>
              <legend className="text-sm font-medium text-slate-800">Type</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ["RESTAURANT", "Restaurant", "Actif dès sa création, avec un compte patron."],
                    ["SUPPLIER", "Fournisseur", "Créé « en attente » : à activer après revue du profil."],
                  ] as const
                ).map(([value, label, help]) => (
                  <label key={value} className="flex cursor-pointer gap-3 rounded-lg border border-slate-200 p-3 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                    <input type="radio" name="type" value={value} checked={type === value} onChange={() => setType(value)} className="mt-1 h-4 w-4 accent-brand-700" />
                    <span>
                      <span className="block text-sm font-semibold">{label}</span>
                      <span className="block text-xs text-slate-600">{help}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="name" label="Nom" error={errors.name} required>
              <input {...fieldA11y("name", errors.name)} className={inputClass} value={profile.name} onChange={set("name")} maxLength={120} />
            </Field>
            {type === "SUPPLIER" && (
              <Field id="activity" label="Activité" error={errors.activity} hint="Ex. boucher, fromager, maraîcher">
                <input {...fieldA11y("activity", errors.activity, "hint")} className={inputClass} value={profile.activity} onChange={set("activity")} maxLength={120} />
              </Field>
            )}
            <Field id="contactEmail" label="E-mail de contact" error={errors.contactEmail}>
              <input {...fieldA11y("contactEmail", errors.contactEmail)} type="email" className={inputClass} value={profile.contactEmail} onChange={set("contactEmail")} maxLength={160} />
            </Field>
            <Field id="phone" label="Téléphone" error={errors.phone}>
              <input {...fieldA11y("phone", errors.phone)} type="tel" className={inputClass} value={profile.phone} onChange={set("phone")} maxLength={20} />
            </Field>
            <div className="sm:col-span-2">
              <Field id="address" label="Adresse" error={errors.address}>
                <input {...fieldA11y("address", errors.address)} className={inputClass} value={profile.address} onChange={set("address")} maxLength={255} />
              </Field>
            </div>
          </div>
        </div>
      </Card>

      {!editing && (
        <Card>
          <CardTitle>{type === "RESTAURANT" ? "Compte du patron" : "Compte du fournisseur"}</CardTitle>
          <AccountIdentityFields values={owner} onChange={setOwner} errors={errors} prefix="owner." />
        </Card>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <LinkButton href="/admin/organisations" variant="secondary">Retour à la liste</LinkButton>
        <Button type="submit" loading={loading} disabled={!online}>
          {editing ? "Enregistrer le profil" : "Créer l'organisation"}
        </Button>
      </div>
    </form>
  );
}
