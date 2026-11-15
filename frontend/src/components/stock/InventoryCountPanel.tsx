"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, ApiError } from "@/lib/api-client";
import { Button } from "../ui/Button";
import { Card, CardTitle } from "../ui/Card";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Alert } from "../ui/States";
import {
  BASE_UNIT_LABELS,
  type BaseUnit,
  type InventoryDetail,
} from "@/lib/stock";

const COUNTED = /^\d{1,7}(\.\d{1,3})?$/;

interface Props {
  inventory: InventoryDetail;
  /** Droit de saisir les compteurs (stock.adjust). */
  canAdjust: boolean;
  /** Droit de valider (stock.manage) : genere les corrections. */
  canValidate: boolean;
}

/**
 * Comptage d'un inventaire. Toutes les lignes sont affichees, la saisie est
 * locale puis envoyee en une seule requete ; la validation demande une
 * confirmation et affiche les ecarts qui vont devenir des corrections.
 */
export function InventoryCountPanel({ inventory, canAdjust, canValidate }: Props) {
  const router = useRouter();
  const online = useOnlineStatus();
  const open = inventory.status === "IN_PROGRESS";

  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(inventory.lines.filter((l) => l.countedQty !== null).map((l) => [l.ingredientId, l.countedQty as string])),
  );
  const [reasons, setReasons] = useState<Record<string, string>>(() =>
    Object.fromEntries(inventory.lines.filter((l) => l.reason).map((l) => [l.ingredientId, l.reason as string])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<"validate" | "cancel" | null>(null);
  const [busy, setBusy] = useState(false);

  /** Ecarts calcules ICI pour l'aperçu ; le serveur recalcule a la validation. */
  const preview = useMemo(() => {
    return inventory.lines.map((l) => {
      const raw = counts[l.ingredientId];
      if (raw === undefined || raw === "" || !COUNTED.test(raw)) return { line: l, counted: null as string | null, diff: null as number | null };
      const counted = raw;
      const diff = Number(counted) - Number(l.theoreticalQty);
      return { line: l, counted, diff: Math.round(diff * 1000) / 1000 };
    });
  }, [inventory.lines, counts]);

  const filled = preview.filter((p) => p.counted !== null).length;
  const discrepancies = preview.filter((p) => p.diff !== null && p.diff !== 0);
  const allCounted = filled === inventory.lines.length;

  async function saveCounts() {
    setMessage(null);
    const local: Record<string, string> = {};
    for (const p of preview) {
      if (p.counted !== null && !COUNTED.test(p.counted)) {
        local[p.line.ingredientId] = "Quantité invalide.";
      }
    }
    setErrors(local);
    if (Object.keys(local).length) return;

    const lines = preview
      .filter((p) => p.counted !== null)
      .map((p) => ({
        ingredientId: p.line.ingredientId,
        countedQty: p.counted as string,
        reason: (reasons[p.line.ingredientId] ?? "").trim() || undefined,
      }));
    if (lines.length === 0) {
      setMessage({ tone: "error", text: "Saisissez au moins un compteur." });
      return;
    }

    setSaving(true);
    try {
      await api(`/stock/inventories/${inventory.id}/lines`, { method: "POST", body: { lines } });
      setMessage({ tone: "success", text: `${lines.length} compteur(s) enregistré(s).` });
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ tone: "error", text: err.message });
      }
    }
    setSaving(false);
  }

  async function run(action: "validate" | "cancel") {
    setBusy(true);
    setMessage(null);
    try {
      await api(`/stock/inventories/${inventory.id}/${action}`, { method: "POST" });
      setMessage({
        tone: "success",
        text:
          action === "validate"
            ? `Inventaire validé : ${discrepancies.length} correction(s) de stock générée(s).`
            : "Inventaire annulé : aucun stock n'a été modifié.",
      });
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) setMessage({ tone: "error", text: err.message });
    }
    setBusy(false);
    setConfirm(null);
  }

  if (!open) {
    return message ? <Alert tone={message.tone}>{message.text}</Alert> : null;
  }

  return (
    <div className="space-y-4">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      <Card>
        <CardTitle action={<span className="text-sm text-slate-600">{filled}/{inventory.lines.length} comptées</span>}>
          Comptage
        </CardTitle>
        <p className="mb-4 text-sm text-slate-600">
          Saisissez ce que vous trouvez physiquement, dans l’unité de base. Enregistrez puis validez quand tout est compté.
        </p>

        <ul className="divide-y divide-slate-100">
          {preview.map(({ line, counted, diff }) => (
            <li key={line.ingredientId} className="py-3">
              <div className="grid gap-2 sm:grid-cols-[1fr_9rem_auto] sm:items-end">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{line.ingredientName}</p>
                  <p className="text-xs text-slate-500">
                    Théorique : {line.theoreticalQty} {BASE_UNIT_LABELS[line.baseUnit as BaseUnit]}
                    {diff !== null && diff !== 0 && (
                      <span className={diff < 0 ? "font-semibold text-red-700" : "font-semibold text-amber-700"}>
                        {" "}· écart {diff > 0 ? "+" : "−"}{Math.abs(diff)}
                      </span>
                    )}
                    {diff === 0 && counted !== null && <span className="text-emerald-700"> · conforme</span>}
                  </p>
                </div>

                <Field id={`count-${line.ingredientId}`} label="Compté" error={errors[line.ingredientId]}>
                  <input
                    {...fieldA11y(`count-${line.ingredientId}`, errors[line.ingredientId])}
                    className={inputClass}
                    value={counts[line.ingredientId] ?? ""}
                    onChange={(e) => setCounts((c) => ({ ...c, [line.ingredientId]: e.target.value }))}
                    inputMode="decimal"
                    placeholder={line.theoreticalQty}
                    disabled={!canAdjust}
                    autoComplete="off"
                  />
                </Field>

                <span className="text-sm text-slate-600">{BASE_UNIT_LABELS[line.baseUnit as BaseUnit]}</span>
              </div>

              {/* Motif exigible par le serveur pour tout ecart non nul. */}
              {diff !== null && diff !== 0 && (
                <div className="mt-2">
                  <Field id={`reason-${line.ingredientId}`} label="Motif de l'écart" error={undefined} hint="Obligatoire avant la validation.">
                    <input
                      {...fieldA11y(`reason-${line.ingredientId}`, undefined, "hint")}
                      className={inputClass}
                      value={reasons[line.ingredientId] ?? ""}
                      onChange={(e) => setReasons((r) => ({ ...r, [line.ingredientId]: e.target.value }))}
                      maxLength={255}
                      placeholder="Comptage, casse non déclarée…"
                      disabled={!canAdjust}
                    />
                  </Field>
                </div>
              )}
            </li>
          ))}
        </ul>

        {canAdjust && (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={saveCounts} loading={saving} disabled={!online || filled === 0}>
              Enregistrer les compteurs
            </Button>
          </div>
        )}
      </Card>

      {canValidate && (
        <Card>
          <CardTitle>Validation</CardTitle>
          <p className="text-sm text-slate-600">
            {discrepancies.length === 0
              ? "Aucun écart constaté pour l'instant : la validation clôturera l'inventaire sans correction."
              : `${discrepancies.length} écart(s) vont devenir autant de mouvements de correction tracés (motif obligatoire).`}
          </p>
          {!allCounted && (
            <p className="mt-2 text-sm text-amber-700">
              {inventory.lines.length - filled} ligne(s) restent à compter : le serveur refusera la validation tant qu’elles ne sont pas saisies.
            </p>
          )}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant="danger" onClick={() => setConfirm("cancel")} loading={busy} disabled={!online}>
              Annuler l’inventaire
            </Button>
            <Button onClick={() => setConfirm("validate")} loading={busy} disabled={!online}>
              Valider l’inventaire
            </Button>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={confirm === "validate"}
        title="Valider cet inventaire ?"
        confirmLabel="Valider"
        loading={busy}
        onConfirm={() => run("validate")}
        onCancel={() => setConfirm(null)}
      >
        {discrepancies.length} écart(s) seront corrigés dans le stock par des mouvements tracés. Les compteurs doivent tous être saisis.
        Cette action clôture l’inventaire.
      </ConfirmDialog>

      <ConfirmDialog
        open={confirm === "cancel"}
        title="Annuler cet inventaire ?"
        confirmLabel="Annuler l'inventaire"
        danger
        loading={busy}
        onConfirm={() => run("cancel")}
        onCancel={() => setConfirm(null)}
      >
        Les compteurs saisis seront perdus et aucun stock ne sera modifié. L’inventaire restera dans l’historique comme annulé.
      </ConfirmDialog>
    </div>
  );
}
