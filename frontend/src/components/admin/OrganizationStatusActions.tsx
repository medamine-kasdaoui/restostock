"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "@/lib/api-client";
import type { Organization } from "@/lib/types";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Alert } from "../ui/States";

/** Activer (revue B2B-01) ou suspendre une organisation, avec motif obligatoire. */
export function OrganizationStatusActions({ organization }: { organization: Organization }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"activate" | "suspend" | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  // Pour une inscription en attente, "suspendre" revient a refuser la demande.
  const pending = organization.status === "PENDING";

  async function confirm() {
    if (dialog === "suspend" && reason.trim().length < 5) {
      setReasonError("Indiquez un motif d'au moins 5 caractères.");
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      await api(`/organizations/${organization.id}/${dialog}`, {
        method: "POST",
        body: dialog === "suspend" ? { reason: reason.trim() } : undefined,
      });
      setMessage({
        tone: "success",
        text:
          dialog === "activate"
            ? "Organisation activée : ses membres peuvent se connecter."
            : pending
              ? "Inscription refusée."
              : "Organisation suspendue : ses membres ont été déconnectés.",
      });
      setDialog(null);
      setReason("");
      router.refresh();
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "Action impossible." });
      setDialog(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <div className="flex flex-wrap gap-2">
        {organization.status !== "ACTIVE" && (
          <Button onClick={() => setDialog("activate")}>{organization.status === "PENDING" ? "Valider et activer" : "Réactiver"}</Button>
        )}
        {organization.status !== "SUSPENDED" && (
          <Button variant="danger" onClick={() => setDialog("suspend")}>{pending ? "Refuser l'inscription" : "Suspendre"}</Button>
        )}
      </div>
      <ConfirmDialog
        open={dialog !== null}
        title={
          dialog === "activate"
            ? `Activer « ${organization.name} » ?`
            : pending
              ? `Refuser l'inscription de « ${organization.name} » ?`
              : `Suspendre « ${organization.name} » ?`
        }
        confirmLabel={dialog === "activate" ? "Activer" : pending ? "Refuser" : "Suspendre"}
        danger={dialog === "suspend"}
        loading={loading}
        onConfirm={confirm}
        onCancel={() => {
          setDialog(null);
          setReasonError(undefined);
        }}
      >
        {dialog === "activate" ? (
          <p>Ses membres pourront se connecter. Vérifiez au préalable les informations du profil.</p>
        ) : (
          <div className="space-y-3">
            <p>
              {pending
                ? "Le fournisseur ne pourra pas se connecter. Le motif est conservé dans l'historique."
                : "Tous ses membres seront déconnectés et ne pourront plus se connecter."}
            </p>
            <Field id="reason" label="Motif" error={reasonError} required>
              <input {...fieldA11y("reason", reasonError)} className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} />
            </Field>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
