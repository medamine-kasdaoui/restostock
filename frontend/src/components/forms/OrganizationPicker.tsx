"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api-client";
import type { MeResponse, MembershipSummary } from "@/lib/types";
import { ORGANIZATION_TYPE_LABELS } from "@/lib/labels";
import { clearPrivateOfflineCache } from "@/lib/pwa-cache";
import { Spinner } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Alert } from "../ui/States";

/** Liste des organisations de la personne ; un clic active le contexte choisi. */
export function OrganizationPicker({ memberships, current }: { memberships: MembershipSummary[]; current?: string | null }) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(membershipId: string) {
    setPending(membershipId);
    setError(null);
    try {
      const me = await api<MeResponse>("/auth/select-organization", { method: "POST", body: { membershipId } });
      await clearPrivateOfflineCache();
      // Rechargement complet : toutes les pages repartent avec le nouveau contexte.
      window.location.assign(me.needsOrganizationChoice ? "/choisir-organisation" : "/accueil");
    } catch (err) {
      setPending(null);
      setError(err instanceof ApiError ? err.message : "Une erreur inattendue est survenue.");
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="error">{error}</Alert>}
      <ul className="space-y-2">
        {memberships.map((m) => (
          <li key={m.membershipId}>
            <button
              type="button"
              onClick={() => choose(m.membershipId)}
              disabled={pending !== null}
              aria-current={current === m.membershipId ? "true" : undefined}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-2 text-left hover:border-brand-500 hover:bg-brand-50 disabled:opacity-60 aria-[current=true]:border-brand-600"
            >
              <span>
                <span className="block font-semibold text-slate-900">{m.organizationName}</span>
                <span className="block text-sm text-slate-600">
                  {ORGANIZATION_TYPE_LABELS[m.organizationType]} · {m.roleLabel}
                  {current === m.membershipId && " · organisation actuelle"}
                </span>
              </span>
              {pending === m.membershipId ? <Spinner /> : <Icon name="chevron" className="h-5 w-5 text-slate-400" />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
