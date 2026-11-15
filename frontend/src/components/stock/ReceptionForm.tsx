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
import { BASE_UNIT_LABELS, ENTRY_UNITS, type BaseUnit, type IngredientView } from "@/lib/stock";

const DECIMAL = /^\d{1,7}(\.\d{1,3})?$/;

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Reception fournisseur : le serveur cree le lot ET son mouvement d'entree
 * dans UNE transaction (pas de lot orphelin, pas de stock fantome).
 */
export function ReceptionForm({ initialIngredientId }: { initialIngredientId?: string }) {
  const router = useRouter();
  const online = useOnlineStatus();

  // L'objet complet vient du IngredientPicker : pas de liste chargee d'avance.
  const [selected, setSelected] = useState<IngredientView | null>(null);
  const [ingredientId, setIngredientId] = useState(initialIngredientId ?? "");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("g");
  const [lotNumber, setLotNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [idemKey, setIdemKey] = useState(newIdempotencyKey);

  const baseUnit = (selected?.baseUnit ?? "G") as BaseUnit;
  const unitOptions = ENTRY_UNITS[baseUnit];

  // Valeur DERIVEE (aucun effet) : unite valide pour la famille de l'ingredient.
  const activeUnit = unitOptions.some((u) => u.value === unit)
    ? unit
    : (unitOptions[unitOptions.length - 1]?.value ?? "g");

  function convertedBase(): string | null {
    if (!DECIMAL.test(quantity)) return null;
    const option = unitOptions.find((u) => u.value === activeUnit) ?? unitOptions[0];
    const base = Number(quantity) * (option?.factor ?? 1);
    return (Math.round(base * 1000) / 1000).toFixed(3);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const local: Record<string, string> = {};
    if (!ingredientId) local.ingredientId = "Choisissez un ingrédient.";
    if (!DECIMAL.test(quantity) || Number(quantity) <= 0) local.quantity = "Quantité attendue (ex. 5).";
    if (unitCost && !DECIMAL.test(unitCost)) local.unitCost = "Coût invalide (ex. 3.200).";
    setErrors(local);
    if (Object.keys(local).length) return;

    const baseQty = convertedBase();
    if (!baseQty) return;

    setLoading(true);
    try {
      const body: Record<string, unknown> = {
        ingredientId,
        receivedQty: baseQty,
        idempotencyKey: idemKey,
      };
      if (lotNumber.trim()) body.lotNumber = lotNumber.trim();
      if (expiryDate) body.expiryDate = new Date(`${expiryDate}T12:00:00`).toISOString();
      if (unitCost) body.unitCost = unitCost;

      await api("/stock/lots", { method: "POST", body });

      setIdemKey(newIdempotencyKey());
      setMessage({ tone: "success", text: `Réception enregistrée : +${baseQty} ${BASE_UNIT_LABELS[baseUnit]}.` });
      setQuantity("");
      setLotNumber("");
      setExpiryDate("");
      setUnitCost("");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fields);
        setMessage({ tone: "error", text: err.message });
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
        <CardTitle>Ingrédient reçu</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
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
          <Field id="lotNumber" label="N° de lot fournisseur" error={errors.lotNumber} hint="Facultatif : généré si absent.">
            <input {...fieldA11y("lotNumber", errors.lotNumber, "hint")} className={inputClass} value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} maxLength={60} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardTitle>Quantité et coût</CardTitle>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="quantity" label="Quantité reçue" error={errors.quantity} required hint={selected ? `Unité de base : ${BASE_UNIT_LABELS[baseUnit]}.` : undefined}>
            <input {...fieldA11y("quantity", errors.quantity, "hint")} className={inputClass} value={quantity} onChange={(e) => setQuantity(e.target.value)} inputMode="decimal" placeholder="0" autoComplete="off" />
          </Field>
          <Field id="unit" label="Unité" error={errors.unit}>
            <select {...fieldA11y("unit", errors.unit)} className={inputClass} value={activeUnit} onChange={(e) => setUnit(e.target.value)}>
              {unitOptions.map((u) => (
                <option key={u.value} value={u.value}>{u.label}</option>
              ))}
            </select>
          </Field>
          <Field id="unitCost" label="Coût unitaire" error={errors.unitCost} hint={`Par ${BASE_UNIT_LABELS[baseUnit]}.`}>
            <input {...fieldA11y("unitCost", errors.unitCost, "hint")} className={inputClass} value={unitCost} onChange={(e) => setUnitCost(e.target.value)} inputMode="decimal" placeholder="0.00" />
          </Field>
        </div>

        <div className="mt-4 max-w-xs">
          <Field id="expiryDate" label="Date de péremption" error={errors.expiryDate} hint="Déclenche les alertes de péremption proche.">
            <input {...fieldA11y("expiryDate", errors.expiryDate, "hint")} type="date" className={inputClass} value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
          </Field>
        </div>

        {preview && preview !== quantity && (
          <p className="mt-3 text-sm text-slate-600">
            Conversion : <span className="font-semibold text-slate-900">{quantity} {activeUnit}</span> →{" "}
            <span className="font-semibold text-slate-900">{preview} {BASE_UNIT_LABELS[baseUnit]}</span>
          </p>
        )}
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <LinkButton href="/stock/lots" variant="secondary">
          Annuler
        </LinkButton>
        <Button type="submit" loading={loading} disabled={!online}>
          Enregistrer la réception
        </Button>
      </div>
    </form>
  );
}
