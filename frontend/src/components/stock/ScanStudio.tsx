"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, ApiError } from "@/lib/api-client";
import { Button } from "../ui/Button";
import { Card, CardTitle } from "../ui/Card";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { inputClass } from "../ui/Field";
import { Alert } from "../ui/States";
import { IngredientPicker } from "./IngredientPicker";
import {
  BASE_UNIT_LABELS,
  ENTRY_UNITS,
  SCAN_DOCUMENT_TYPE_LABELS,
  SCAN_STATUS_LABELS,
  type BaseUnit,
  type IngredientView,
  type ScanView,
} from "@/lib/stock";

const DECIMAL = /^\d{1,7}(\.\d{1,3})?$/;

interface DraftLine {
  ingredientId: string;
  quantity: string;
  unit: string;
  lotNumber: string;
  expiryDate: string;
  unitCost: string;
}

function emptyLine(): DraftLine {
  return { ingredientId: "", quantity: "", unit: "g", lotNumber: "", expiryDate: "", unitCost: "" };
}

interface Props {
  scan: ScanView;
  canManage: boolean;
  canAdjust: boolean;
}

/**
 * Atelier de confirmation d'un scan (Etape 6/7) : le document photographie est
 * affiche, l'utilisateur declare les lignes recues (ou corrige celles proposes
 * par l'OCR au debut de l'Etape 7), puis CONFIRME. Seule cette confirmation
 * cree des lots + entrees, et elle exige stock.manage cote serveur.
 */
export function ScanStudio({ scan, canManage, canAdjust }: Props) {
  const router = useRouter();
  const online = useOnlineStatus();

  // Ingredients connus (id -> objet), alimentes par les pickers de chaque ligne.
  const [known, setKnown] = useState<Record<string, IngredientView>>({});
  const [lines, setLines] = useState<DraftLine[]>(() => {
    // Brouillon OCR pre-rempli si le service l'a deja rempli, sinon saisie vide.
    const draft = scan.extractedData?.lines ?? [];
    if (draft.length === 0) return [emptyLine()];
    return draft.map((l) => ({
      ingredientId: "",
      quantity: l.quantity != null ? String(l.quantity) : "",
      unit: l.unit ?? "g",
      lotNumber: "",
      expiryDate: "",
      unitCost: l.price != null ? String(l.price) : "",
    }));
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [loading, setLoading] = useState<"confirm" | "reject" | "ocr" | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const pending = scan.status === "PENDING" || scan.status === "FAILED";

  function patchLine(index: number, patch: Partial<DraftLine>) {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  /** Unite de base de l'ingredient courant de cette ligne (G, ML ou PIECE). */
  function baseUnitOf(line: DraftLine): BaseUnit {
    return (known[line.ingredientId]?.baseUnit ?? "G") as BaseUnit;
  }

  /** Valeur DERIVEE : si l'unite choisie n'existe pas dans la famille, on retombe sur la plus grande. */
  function activeUnitOf(line: DraftLine): string {
    const options = ENTRY_UNITS[baseUnitOf(line)];
    return options.some((u) => u.value === line.unit) ? line.unit : (options[options.length - 1]?.value ?? "g");
  }

  function validate(): boolean {
    const local: Record<string, string> = {};
    if (lines.length === 0) local.lines = "Ajoutez au moins une ligne.";
    lines.forEach((line, i) => {
      if (!line.ingredientId) local[`ingredient-${i}`] = "Ingrédient requis.";
      if (!DECIMAL.test(line.quantity) || Number(line.quantity) <= 0) {
        local[`quantity-${i}`] = "Quantité attendue (ex. 2.500).";
      }
      if (line.unitCost && !DECIMAL.test(line.unitCost)) local[`unitCost-${i}`] = "Coût invalide (ex. 3.200).";
      if (line.lotNumber.length > 60) local[`lot-${i}`] = "60 caractères maximum.";
    });
    setErrors(local);
    return Object.keys(local).length === 0;
  }

  async function onConfirm() {
    setConfirmOpen(false);
    setLoading("confirm");
    setMessage(null);
    try {
      await api<ScanView>(`/stock/scans/${scan.id}/confirm`, {
        method: "POST",
        body: {
          lines: lines.map((l) => {
            const body: Record<string, unknown> = {
              ingredientId: l.ingredientId,
              quantity: l.quantity,
              unit: activeUnitOf(l),
            };
            if (l.lotNumber.trim()) body.lotNumber = l.lotNumber.trim();
            if (l.expiryDate) body.expiryDate = new Date(`${l.expiryDate}T12:00:00`).toISOString();
            if (l.unitCost) body.unitCost = l.unitCost;
            return body;
          }),
        },
      });
      setMessage({ tone: "success", text: "Scan confirmé : les lots et entrées ont été créés." });
      setLoading(null);
      router.refresh();
      return;
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "La confirmation a échoué." });
    }
    setLoading(null);
  }

  async function onReject() {
    setLoading("reject");
    setMessage(null);
    try {
      await api<ScanView>(`/stock/scans/${scan.id}/reject`, {
        method: "POST",
        body: { reason: rejectReason.trim() || undefined },
      });
      setRejectOpen(false);
      setMessage({ tone: "success", text: "Scan rejeté. Vous pouvez saisir les lignes à la main dans les mouvements." });
      setLoading(null);
      router.refresh();
      return;
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "Le rejet a échoué." });
    }
    setLoading(null);
  }

  /** Relance la reconnaissance (Etape 7) : bouton apres un echec ou un service redevenu dispo. */
  async function onRetryOcr() {
    setLoading("ocr");
    setMessage(null);
    try {
      const updated = await api<ScanView>(`/stock/scans/${scan.id}/ocr`, { method: "POST" });
      if (updated.status === "FAILED") {
        setMessage({ tone: "error", text: updated.errorMessage ?? "La reconnaissance a encore échoué." });
      } else if (updated.extractedData && updated.extractedData.lines.length > 0) {
        setMessage({ tone: "success", text: `${updated.extractedData.lines.length} ligne(s) reconnue(s). Vérifiez-les avant de confirmer.` });
      } else {
        setMessage({ tone: "success", text: "Reconnaissance terminée : aucun texte exploitable détecté, saisissez à la main." });
      }
      setLoading(null);
      router.refresh();
      return;
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof ApiError ? err.message : "La relance de l'OCR a échoué." });
    }
    setLoading(null);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setConfirmOpen(true);
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle>{SCAN_DOCUMENT_TYPE_LABELS[scan.documentType]} · {SCAN_STATUS_LABELS[scan.status]}</CardTitle>
        <figure className="space-y-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- document servi par le relai avec verif de session */}
          <img
            src={scan.documentUrl}
            alt={`Document téléversé : ${SCAN_DOCUMENT_TYPE_LABELS[scan.documentType]}`}
            className="max-h-96 rounded-lg border border-slate-200 object-contain"
          />
          <figcaption className="text-xs text-slate-500">
            Photographiez ce document pour archiver la preuve d&apos;entrée en stock.
          </figcaption>
        </figure>
        {scan.extractedData && scan.extractedData.lines.length > 0 && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            <p className="font-semibold">Brouillon reconnu automatiquement</p>
            {scan.extractedData.supplierName && <p>Fournisseur proposé : {scan.extractedData.supplierName}</p>}
            {scan.extractedData.total != null && <p>Total du document : {scan.extractedData.total.toFixed(3)}</p>}
            {scan.confidence != null && (
              <p>Confiance de reconnaissance : {Math.round(Number(scan.confidence) * 100)} %</p>
            )}
            <p className="mt-1 text-xs text-slate-500">
              Ce brouillon n&apos;est qu&apos;une proposition : vérifiez chaque ligne contre le document avant de confirmer.
            </p>
          </div>
        )}
        {scan.status === "FAILED" && (
          <Alert tone="error">
            La reconnaissance automatique a échoué{scan.errorMessage ? ` : ${scan.errorMessage}` : "."} Vous pouvez
            relancer l&apos;OCR ou saisir les lignes à la main ci-dessous.
          </Alert>
        )}
      </Card>

      {pending ? (
        <Card>
          <CardTitle>Lignes reçues</CardTitle>
          <form onSubmit={onSubmit} className="space-y-4">
            {lines.map((line, i) => {
              const options = ENTRY_UNITS[baseUnitOf(line)];
              const activeUnit = activeUnitOf(line);
              const option = options.find((u) => u.value === activeUnit) ?? options[0];
              const base = Number(line.quantity) * (option?.factor ?? 1);
              return (
                <fieldset key={i} className="rounded-lg border border-slate-200 p-3">
                  <legend className="px-1 text-sm font-semibold text-slate-700">Ligne {i + 1}</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="sm:col-span-2 text-sm font-medium text-slate-700" htmlFor={`ingredient-${i}`}>
                      Ingrédient
                    </label>
                    <div className="sm:col-span-2">
                      <IngredientPicker
                        id={`ingredient-${i}`}
                        value={line.ingredientId}
                        error={errors[`ingredient-${i}`]}
                        onPick={(ing) => {
                          if (ing) setKnown((prev) => ({ ...prev, [ing.id]: ing }));
                          patchLine(i, { ingredientId: ing?.id ?? "" });
                        }}
                      />
                    </div>
                    {errors[`ingredient-${i}`] && <p className="text-sm text-red-600">{errors[`ingredient-${i}`]}</p>}

                    <label className="sm:col-span-2 text-sm font-medium text-slate-700" htmlFor={`quantity-${i}`}>
                      Quantité reçue
                    </label>
                    <input
                      id={`quantity-${i}`}
                      type="text"
                      inputMode="decimal"
                      value={line.quantity}
                      onChange={(e) => patchLine(i, { quantity: e.target.value })}
                      className={inputClass}
                      placeholder="2.500"
                      aria-invalid={!!errors[`quantity-${i}`]}
                    />
                    <select
                      value={activeUnit}
                      onChange={(e) => patchLine(i, { unit: e.target.value })}
                      className={inputClass}
                      aria-label={`Unité de la ligne ${i + 1}`}
                    >
                      {options.map((u) => (
                        <option key={u.value} value={u.value}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                    {errors[`quantity-${i}`] && <p className="text-sm text-red-600">{errors[`quantity-${i}`]}</p>}
                    {DECIMAL.test(line.quantity) && (
                      <p className="text-sm text-slate-500 sm:col-span-2">
                        → {base.toFixed(3)} {BASE_UNIT_LABELS[baseUnitOf(line)]} enregistrés en base.
                      </p>
                    )}

                    <label className="text-sm font-medium text-slate-700" htmlFor={`lot-${i}`}>
                      N° de lot (optionnel)
                    </label>
                    <input
                      id={`lot-${i}`}
                      type="text"
                      value={line.lotNumber}
                      onChange={(e) => patchLine(i, { lotNumber: e.target.value })}
                      className={inputClass}
                      placeholder="LOT-2026-001"
                    />
                    {errors[`lot-${i}`] && <p className="text-sm text-red-600">{errors[`lot-${i}`]}</p>}

                    <label className="text-sm font-medium text-slate-700" htmlFor={`expiry-${i}`}>
                      Péremption (optionnel)
                    </label>
                    <input
                      id={`expiry-${i}`}
                      type="date"
                      value={line.expiryDate}
                      onChange={(e) => patchLine(i, { expiryDate: e.target.value })}
                      className={inputClass}
                    />

                    <label className="text-sm font-medium text-slate-700" htmlFor={`cost-${i}`}>
                      Coût unitaire (optionnel)
                    </label>
                    <input
                      id={`cost-${i}`}
                      type="text"
                      inputMode="decimal"
                      value={line.unitCost}
                      onChange={(e) => patchLine(i, { unitCost: e.target.value })}
                      className={inputClass}
                      placeholder="3.200"
                    />
                    {errors[`unitCost-${i}`] && <p className="text-sm text-red-600">{errors[`unitCost-${i}`]}</p>}
                  </div>
                  {lines.length > 1 && (
                    <Button
                      type="button"
                      variant="secondary"
                      className="mt-2"
                      onClick={() => setLines((prev) => prev.filter((_, j) => j !== i))}
                    >
                      Supprimer la ligne {i + 1}
                    </Button>
                  )}
                </fieldset>
              );
            })}

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => setLines((prev) => [...prev, emptyLine()])}>
                Ajouter une ligne
              </Button>
            </div>

            {errors.lines && <Alert tone="error">{errors.lines}</Alert>}
            {message && <Alert tone={message.tone}>{message.text}</Alert>}
            {!online && <Alert tone="warning">La confirmation nécessite une connexion internet.</Alert>}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={loading === "confirm"} disabled={!online || !canManage}>
                Confirmer et créer les entrées
              </Button>
              {canAdjust && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={onRetryOcr}
                  loading={loading === "ocr"}
                  disabled={!online}
                >
                  Relancer l&apos;OCR
                </Button>
              )}
              {canAdjust && (
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => setRejectOpen(true)}
                  loading={loading === "reject"}
                  disabled={!online}
                >
                  Rejeter ce scan
                </Button>
              )}
            </div>
            {!canManage && (
              <p className="text-sm text-slate-500">
                La confirmation exige le droit « gérer le stock » (stock.manage). Votre rôle ne le permet pas.
              </p>
            )}
          </form>
        </Card>
      ) : (
        <Card>
          <CardTitle>Scan traité</CardTitle>
          <p className="text-sm text-slate-700">
            Ce document a déjà été {scan.status === "CONFIRMED" ? "confirmé" : "traité"}. Les lignes ne sont plus
            modifiables : un mouvement validé ne se supprime pas, il se corrige.
          </p>
          <Button type="button" variant="secondary" onClick={() => router.push("/stock/mouvements")}>
            Voir le journal des mouvements
          </Button>
        </Card>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Confirmer ce scan ?"
        confirmLabel="Confirmer"
        loading={loading === "confirm"}
        onConfirm={onConfirm}
        onCancel={() => setConfirmOpen(false)}
      >
        {lines.length} ligne(s) seront ajoutées au stock. Cette action créera des lots et des mouvements d&apos;entrée
        tracés ; elle ne peut pas être annulée, seulement corrigée.
      </ConfirmDialog>

      <ConfirmDialog
        open={rejectOpen}
        title="Rejeter ce scan ?"
        confirmLabel="Rejeter"
        danger
        loading={loading === "reject"}
        onConfirm={onReject}
        onCancel={() => setRejectOpen(false)}
      >
        <label className="block text-sm font-medium text-slate-700" htmlFor="reject-reason">
          Motif (optionnel)
        </label>
        <input
          id="reject-reason"
          type="text"
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          maxLength={255}
          className={`${inputClass} mt-1`}
          placeholder="Document illisible, doublon…"
        />
      </ConfirmDialog>
    </div>
  );
}
