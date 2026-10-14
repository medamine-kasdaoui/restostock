"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, ApiError } from "@/lib/api-client";
import { PERMISSION_LABELS, ROLE_LABELS } from "@/lib/labels";
import { DELEGABLE_PERMISSIONS, ROLES_ASSIGNABLE_BY_PATRON, type MembershipRole } from "@/lib/permissions";
import type { Employee } from "@/lib/types";
import { Button, LinkButton } from "../ui/Button";
import { Card, CardTitle } from "../ui/Card";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Alert } from "../ui/States";
import { AccountIdentityFields, emptyIdentity, validateIdentity, type IdentityValues } from "./AccountIdentityFields";

/** Formulaire de creation OU de modification d'un employe (le meme composant, deux modes via les props). */
export function EmployeeForm({ employee }: { employee?: Employee }) {
  const router = useRouter();
  const online = useOnlineStatus();
  const editing = !!employee;

  const [identity, setIdentity] = useState<IdentityValues>(
    employee
      ? { firstName: employee.firstName, lastName: employee.lastName, email: employee.email, phone: employee.phone ?? "", temporaryPassword: "" }
      : emptyIdentity,
  );
  const [role, setRole] = useState<MembershipRole>(employee?.role ?? "CHEF");
  const [delegations, setDelegations] = useState<string[]>(employee?.delegations ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const available = DELEGABLE_PERMISSIONS[role] ?? [];

  function changeRole(next: MembershipRole) {
    setRole(next);
    // On retire les delegations qui n'existent pas pour le nouveau role.
    setDelegations((d) => d.filter((p) => (DELEGABLE_PERMISSIONS[next] ?? []).includes(p as never)));
  }

  function toggle(p: string) {
    setDelegations((d) => (d.includes(p) ? d.filter((x) => x !== p) : [...d, p]));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const local = validateIdentity(identity, "", !editing);
    setErrors(local);
    if (Object.keys(local).length) return;

    setLoading(true);
    try {
      if (editing) {
        const updated = await api<Employee>(`/users/${employee.membershipId}`, {
          method: "PATCH",
          body: { firstName: identity.firstName, lastName: identity.lastName, phone: identity.phone, role, delegations },
        });
        setMessage({ tone: "success", text: `Compte de ${updated.firstName} ${updated.lastName} enregistré.` });
        router.refresh(); // recharge les donnees serveur de la page
      } else {
        const created = await api<Employee>("/users", {
          method: "POST",
          body: {
            firstName: identity.firstName,
            lastName: identity.lastName,
            email: identity.email,
            phone: identity.phone || undefined,
            temporaryPassword: identity.temporaryPassword,
            role,
            delegations,
          },
        });
        router.push(`/admin/utilisateurs/${created.membershipId}?cree=1`);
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
        <CardTitle>Identité</CardTitle>
        <AccountIdentityFields values={identity} onChange={setIdentity} errors={errors} mode={editing ? "edit" : "create"} />
      </Card>

      <Card>
        <CardTitle>Rôle et droits</CardTitle>
        <div className="space-y-4">
          <Field id="role" label="Rôle" error={errors.role} required hint="Le rôle Patron ne peut être attribué que par l'administrateur technique.">
            <select {...fieldA11y("role", errors.role, "hint")} className={inputClass} value={role} onChange={(e) => changeRole(e.target.value as MembershipRole)}>
              {ROLES_ASSIGNABLE_BY_PATRON.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </Field>

          <fieldset>
            <legend className="text-sm font-medium text-slate-800">Délégations</legend>
            {available.length === 0 ? (
              <p className="mt-1 text-sm text-slate-600">Aucune délégation possible pour ce rôle.</p>
            ) : (
              <div className="mt-2 space-y-2">
                {available.map((p) => (
                  <label key={p} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3">
                    <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={delegations.includes(p)} onChange={() => toggle(p)} />
                    <span className="text-sm">{PERMISSION_LABELS[p] ?? p}</span>
                  </label>
                ))}
              </div>
            )}
            {errors.delegations && <p className="mt-1 text-sm text-red-700" role="alert">{errors.delegations}</p>}
          </fieldset>
        </div>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <LinkButton href="/admin/utilisateurs" variant="secondary">
          Retour à la liste
        </LinkButton>
        <Button type="submit" loading={loading} disabled={!online}>
          {editing ? "Enregistrer les modifications" : "Créer le compte"}
        </Button>
      </div>
    </form>
  );
}
