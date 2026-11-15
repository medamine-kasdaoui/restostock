"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "@/lib/api-client";
import type { Employee } from "@/lib/types";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { Alert } from "../ui/States";

type Action = "deactivate" | "reactivate" | "revoke-sessions";

/**
 * Actions sensibles sur un compte, toujours precedees d'une confirmation.
 * basePath : /users/:id pour le patron, /organizations/:org/owners/:id pour l'admin.
 */
export function EmployeeActions({ employee, basePath, allowRevoke = true }: { employee: Employee; basePath: string; allowRevoke?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState<Action | null>(null);
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const name = `${employee.firstName} ${employee.lastName}`;

  async function run(action: Action) {
    setPending(action);
    setMessage(null);
    try {
      const res = await api<{ sessionsClosed?: number }>(`${basePath}/${action}`, { method: "POST" });
      const text =
        action === "deactivate"
          ? `${name} ne peut plus se connecter. Ses sessions ont été fermées.`
          : action === "reactivate"
            ? `${name} peut de nouveau se connecter.`
            : `${res.sessionsClosed ?? 0} session(s) fermée(s).`;
      setMessage({ tone: "success", text });
      router.refresh();
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "Action impossible." });
    } finally {
      setPending(null);
      setConfirm(null);
    }
  }

  const active = employee.status === "ACTIVE";
  return (
    <div className="space-y-3">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
      <div className="flex flex-wrap gap-2">
        {active ? (
          <Button variant="danger" onClick={() => setConfirm("deactivate")} loading={pending === "deactivate"}>
            Désactiver le compte
          </Button>
        ) : (
          <Button onClick={() => setConfirm("reactivate")} loading={pending === "reactivate"}>
            Réactiver le compte
          </Button>
        )}
        {active && allowRevoke && (
          <Button variant="secondary" onClick={() => setConfirm("revoke-sessions")} loading={pending === "revoke-sessions"}>
            Fermer ses sessions
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm === "deactivate"
            ? `Désactiver le compte de ${name} ?`
            : confirm === "reactivate"
              ? `Réactiver le compte de ${name} ?`
              : `Fermer les sessions de ${name} ?`
        }
        confirmLabel={confirm === "deactivate" ? "Désactiver" : confirm === "reactivate" ? "Réactiver" : "Fermer les sessions"}
        danger={confirm === "deactivate"}
        loading={pending !== null}
        onConfirm={() => confirm && run(confirm)}
        onCancel={() => setConfirm(null)}
      >
        {confirm === "deactivate" && "La personne sera déconnectée immédiatement et ne pourra plus se connecter. Son historique est conservé."}
        {confirm === "reactivate" && "La personne pourra de nouveau se connecter avec son mot de passe actuel."}
        {confirm === "revoke-sessions" && "La personne devra se reconnecter sur tous ses appareils. Son compte reste actif."}
      </ConfirmDialog>
    </div>
  );
}
