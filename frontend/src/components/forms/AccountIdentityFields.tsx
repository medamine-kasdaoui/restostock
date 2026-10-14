"use client";

import { Button } from "../ui/Button";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { generateTemporaryPassword } from "./password-generator";

export interface IdentityValues {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  temporaryPassword: string;
}

export const emptyIdentity: IdentityValues = { firstName: "", lastName: "", email: "", phone: "", temporaryPassword: "" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9 ]{8,20}$/;

/** Verification locale, alignee sur les DTO du backend (qui revérifie de toute facon). */
export function validateIdentity(v: IdentityValues, prefix = "", withPassword = true): Record<string, string> {
  const e: Record<string, string> = {};
  if (!v.firstName.trim()) e[`${prefix}firstName`] = "Le prénom est obligatoire.";
  if (!v.lastName.trim()) e[`${prefix}lastName`] = "Le nom est obligatoire.";
  if (withPassword && !EMAIL.test(v.email.trim())) e[`${prefix}email`] = "Adresse e-mail invalide.";
  if (v.phone.trim() && !PHONE.test(v.phone.trim())) e[`${prefix}phone`] = "Numéro invalide (chiffres et espaces, 8 à 20).";
  if (withPassword) {
    const p = v.temporaryPassword;
    if (p.length < 10 || !/[A-Za-z]/.test(p) || !/\d/.test(p)) {
      e[`${prefix}temporaryPassword`] = "10 caractères minimum, avec au moins une lettre et un chiffre.";
    }
  }
  return e;
}

interface Props {
  values: IdentityValues;
  onChange: (v: IdentityValues) => void;
  errors: Record<string, string>;
  /** Prefixe des erreurs serveur pour les objets imbriques (ex. "owner."). */
  prefix?: string;
  /** En modification : e-mail non modifiable et pas de mot de passe. */
  mode?: "create" | "edit";
}

/**
 * Champs d'identite reutilises par 3 formulaires (employe, organisation,
 * responsable). Composant "controle" : la valeur vient des props et chaque
 * frappe remonte au parent via onChange.
 */
export function AccountIdentityFields({ values, onChange, errors, prefix = "", mode = "create" }: Props) {
  const set = (key: keyof IdentityValues) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...values, [key]: e.target.value });
  const id = (k: string) => `${prefix.replace(".", "-")}${k}`;
  const err = (k: string) => errors[`${prefix}${k}`];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id={id("firstName")} label="Prénom" error={err("firstName")} required>
        <input {...fieldA11y(id("firstName"), err("firstName"))} className={inputClass} autoComplete="off" value={values.firstName} onChange={set("firstName")} maxLength={80} />
      </Field>
      <Field id={id("lastName")} label="Nom" error={err("lastName")} required>
        <input {...fieldA11y(id("lastName"), err("lastName"))} className={inputClass} autoComplete="off" value={values.lastName} onChange={set("lastName")} maxLength={80} />
      </Field>
      <Field id={id("email")} label="Adresse e-mail" error={err("email")} required={mode === "create"} hint={mode === "edit" ? "L'adresse e-mail sert d'identifiant et ne peut pas être modifiée." : undefined}>
        <input {...fieldA11y(id("email"), err("email"), mode === "edit" ? "hint" : undefined)} type="email" inputMode="email" autoComplete="off" className={inputClass} value={values.email} onChange={set("email")} disabled={mode === "edit"} maxLength={160} />
      </Field>
      <Field id={id("phone")} label="Téléphone" error={err("phone")} hint="Facultatif">
        <input {...fieldA11y(id("phone"), err("phone"), "hint")} type="tel" inputMode="tel" autoComplete="off" className={inputClass} value={values.phone} onChange={set("phone")} maxLength={20} />
      </Field>
      {mode === "create" && (
        <div className="sm:col-span-2">
          <Field
            id={id("temporaryPassword")}
            label="Mot de passe provisoire"
            error={err("temporaryPassword")}
            hint="Transmettez-le à la personne : elle devra le remplacer à sa première connexion."
            required
          >
            <div className="flex gap-2">
              <input {...fieldA11y(id("temporaryPassword"), err("temporaryPassword"), "hint")} className={`${inputClass} font-mono`} autoComplete="new-password" value={values.temporaryPassword} onChange={set("temporaryPassword")} maxLength={72} />
              <Button type="button" variant="secondary" onClick={() => onChange({ ...values, temporaryPassword: generateTemporaryPassword() })}>
                Générer
              </Button>
            </div>
          </Field>
        </div>
      )}
    </div>
  );
}
