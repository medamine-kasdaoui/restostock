"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, ApiError } from "@/lib/api-client";
import { Button, LinkButton } from "../ui/Button";
import { Card, CardTitle } from "../ui/Card";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Alert } from "../ui/States";
import { IngredientPicker } from "./IngredientPicker";
import {
  BASE_UNIT_LABELS,
  ENTRY_UNITS,
  MOVEMENT_TYPE_LABELS,
  type BaseUnit,
  type IngredientView,
  type MovementType,
} from "@/lib/stock";

interface Props {
  /** Ingrédient pre-selectionne (depuis la fiche ingredient). */
  initialIngredientId?: string;
  /** Type pre-selectionne (depuis les raccourcis du tableau de bord). */
  initialType?: MovementType;
}

const DECIMAL = /^\d{1,7}(\.\d{1,3})?$/;
const ALL_TYPES: MovementType[] = ["ENTRY", "EXIT", "LOSS", "CORRECTION"];

/** Cle d'idempotence : generee UNE fois par saisie, re-envoyee en cas de rejeu. */
function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Saisie d'un mouvement. Regles metier cote client (le serveur re-verifie) :
 * - quantite au format decimal strict, convertie EXPLICITEMENT (kg->g, L->mL),
 *   jamais de conversion masse <-> volume ;
 * - motif obligatoire pour perte et correction, sens obligatoire pour correction ;
 * - cle d'idempotence par saisie + bouton loading : pas de double soumission.
 */
export function MovementForm({ initialIngredientId, initialType }: Props) {
  const router = useRouter();
  const online = useOnlineStatus();

  // L'objet complet vient du IngredientPicker : pas de liste chargee d'avance.
  const [selected, setSelected] = useState<IngredientView | null>(null);
  const [ingredientId, setIngredientId] = useState(initialIngredientId ?? "");
  const [type, setType] = useState<MovementType>(initialType ?? "EXIT");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("g");
  const [reason, setReason] = useState("");
  const [direction, setDirection] = useState<"INCREASE" | "DECREASE">("DECREASE");
  const [lotNumber, setLotNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [idemKey, setIdemKey] = useState(newIdempotencyKey);

  const baseUnit = (selected?.baseUnit ?? "G") as BaseUnit;
  const unitOptions = ENTRY_UNITS[baseUnit];

  // Valeur DERIVEE (aucun effet) : si l'unite choisie n'existe pas dans la
  // famille de l'ingredient courant (changement d'ingrédient), on retombe sur
  // la plus grande unite de cette famille (kg, L, pièce).
  const activeUnit = unitOptions.some((u) => u.value === unit)
    ? unit
    : (unitOptions[unitOptions.length - 1]?.value ?? "g");

  const isEntry = type === "ENTRY";
  const needsReason = type === "LOSS" || type === "CORRECTION";

  /** Quantite en unites de base apres conversion EXPLICITE (facteur connu). */
  function convertedBase(): string | null {
    if (!DECIMAL.test(quantity)) return null;
    const option = unitOptions.find((u) => u.value === activeUnit) ?? unitOptions[0];
    const base = Number(quantity) * (option?.factor ?? 1);
    return (Math.round(base * 1000) / 1000).toFixed(3);
  }

  function validate(): boolean {
    const local: Record<string, string> = {};
    if (!ingredientId) local.ingredientId = "Choisissez un ingrédient.";
    if (!DECIMAL.test(quantity) || Number(quantity) <= 0) local.quantity = "Quantité attendue (ex. 2.500).";
    if (needsReason && reason.trim().length < 2) local.reason = "Le motif est obligatoire (2 caractères minimum).";
    if (reason.length > 255) local.reason = "255 caractères maximum.";
    if (type === "CORRECTION" && !direction) local.direction = "Indiquez le sens de la correction.";
    if (unitCost && !DECIMAL.test(unitCost)) local.unitCost = "Coût invalide (ex. 3.200).";
    setErrors(local);
    return Object.keys(local).length === 0;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (!validate()) return;

    const baseQty = convertedBase();
    if (!baseQty) {
      setErrors({ quantity: "Quantité invalide." });
      return;
    }

    setLoading(true);
    try {
      const body: Record<string, unknown> = {
        ingredientId,
        type,
        quantity: baseQty,
        idempotencyKey: idemKey,
      };
      if (reason.trim()) body.reason = reason.trim();
      if (type === "CORRECTION") body.direction = direction;
      if (isEntry) {
        if (lotNumber.trim()) body.lotNumber = lotNumber.trim();
        if (expiryDate) body.expiryDate = new Date(`${expiryDate}T12:00:00`).toISOString();
        if (unitCost) body.unitCost = unitCost;
      }

      await api("/stock/movements", { method: "POST", body });

      // Reussite : nouvelle cle pour un eventuel mouvement suivant.
      setIdemKey(newIdempotencyKey());
      setMessage({
        tone: "success",
        text: `${MOVEMENT_TYPE_LABELS[type]} enregistrée : ${isEntry ? "+" : "−"}${baseQty} ${BASE_UNIT_LABELS[baseUnit]}.`,
      });
      setQuantity("");
      setReason("");
      setLotNumber("");
      setExpiryDate("");
      setUnitCost("");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ tone: "error", text: err.message });
        // Rejeu possible : on regenere la cle apres un conflit d'idempotence rejoue.
        if (err.code === "IDEMPOTENCY_CONFLICT") setIdemKey(newIdempotencyKey());
      }
    }
    setLoading(false);
  }

  const preview = convertedBase();

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      <Card>
        <CardTitle>Mouvement</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="type" label="Type" error={errors.type} hint="Une entrée crée toujours son lot ; une sortie suit la règle FEFO.">
            <select
              {...fieldA11y("type", errors.type, "hint")}
              className={inputClass}
              value={type}
              onChange={(e) => setType(e.target.value as MovementType)}
            >
              {ALL_TYPES.map((t) => (
                <option key={t} value={t}>{MOVEMENT_TYPE_LABELS[t]}</option>
              ))}
            </select>
          </Field>

          <Field id="ingredientId" label="Ingrédient" error={errors.ingredientId} required hint="Tapez quelques lettres pour trouver l’ingrédient (recherche par nom).">
            <IngredientPicker
              id="ingredientId"
              value={ingredientId}
              initialIngredientId={initialIngredientId}
              error={errors.ingredientId}
              onPick={(ing) => {
                setSelected(ing);
                setIngredientId(ing?.id ?? "");
              }}
            />
          </Field>
        </div>

        {type === "CORRECTION" && (
          <div className="mt-4">
            <Field id="direction" label="Sens de la correction" error={errors.direction} hint="La correction compense un écart : hausse (surplus constaté) ou baisse (manquant).">
              <select
                {...fieldA11y("direction", errors.direction, "hint")}
                className={inputClass}
                value={direction}
                onChange={(e) => setDirection(e.target.value as "INCREASE" | "DECREASE")}
              >
                <option value="INCREASE">Hausse (+) — surplus constaté</option>
                <option value="DECREASE">Baisse (−) — manquant constaté</option>
              </select>
            </Field>
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Quantité</CardTitle>
        <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <Field id="quantity" label="Quantité" error={errors.quantity} required hint={selected ? `Unité de base : ${BASE_UNIT_LABELS[baseUnit]}.` : undefined}>
            <input
              {...fieldA11y("quantity", errors.quantity, "hint")}
              className={inputClass}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              inputMode="decimal"
              placeholder="0"
              autoComplete="off"
            />
          </Field>
          <Field id="unit" label="Unité" error={errors.unit}>
            <select {...fieldA11y("unit", errors.unit)} className={inputClass} value={activeUnit} onChange={(e) => setUnit(e.target.value)}>
              {unitOptions.map((u) => (
                <option key={u.value} value={u.value}>{u.label}</option>
              ))}
            </select>
          </Field>
        </div>

        {/* Conversion explicite : l'utilisateur voit ce qui part en base. */}
        {preview && preview !== quantity && (
          <p className="mt-2 text-sm text-slate-600">
            Conversion : <span className="font-semibold text-slate-900">{quantity} {activeUnit}</span> →{" "}
            <span className="font-semibold text-slate-900">{preview} {BASE_UNIT_LABELS[baseUnit]}</span>
          </p>
        )}
        <p className="mt-2 text-xs text-slate-500">
          Les conversions se font uniquement à l’intérieur d’une famille (masse↔masse, volume↔volume) : jamais de masse convertie en volume.
        </p>
      </Card>

      {(needsReason || isEntry) && (
        <Card>
          <CardTitle>{isEntry ? "Réception" : "Motif"}</CardTitle>
          <div className="space-y-4">
            {needsReason && (
              <Field
                id="reason"
                label="Motif"
                error={errors.reason}
                required
                hint={type === "LOSS" ? "Pérémation, casse, dégradation… ce motif figure dans l'historique." : "Écart constaté, décision : ce motif figure dans l'historique."}
              >
                <input
                  {...fieldA11y("reason", errors.reason, "hint")}
                  className={inputClass}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={255}
                />
              </Field>
            )}

            {isEntry && (
              <div className="grid gap-4 sm:grid-cols-3">
                <Field id="lotNumber" label="N° de lot" error={errors.lotNumber} hint="Facultatif : généré automatiquement.">
                  <input {...fieldA11y("lotNumber", errors.lotNumber, "hint")} className={inputClass} value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} maxLength={60} />
                </Field>
                <Field id="expiryDate" label="Péremption" error={errors.expiryDate} hint="Date portée sur le bon.">
                  <input {...fieldA11y("expiryDate", errors.expiryDate, "hint")} type="date" className={inputClass} value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
                </Field>
                <Field id="unitCost" label="Coût unitaire" error={errors.unitCost} hint={`Par ${BASE_UNIT_LABELS[baseUnit]}.`}>
                  <input {...fieldA11y("unitCost", errors.unitCost, "hint")} className={inputClass} value={unitCost} onChange={(e) => setUnitCost(e.target.value)} inputMode="decimal" placeholder="0.00" />
                </Field>
              </div>
            )}
          </div>
        </Card>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <LinkButton href="/stock/mouvements" variant="secondary">
          Annuler
        </LinkButton>
        <Button type="submit" loading={loading} disabled={!online}>
          Enregistrer le mouvement
        </Button>
      </div>
    </form>
  );
}
