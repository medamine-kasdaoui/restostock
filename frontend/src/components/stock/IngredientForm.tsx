"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { api, ApiError } from "@/lib/api-client";
import { Button, LinkButton } from "../ui/Button";
import { Card, CardTitle } from "../ui/Card";
import { Field, fieldA11y, inputClass } from "../ui/Field";
import { Alert } from "../ui/States";
import { BASE_UNIT_LABELS, type BaseUnit, type IngredientDetail, type IngredientView } from "@/lib/stock";

interface CategoryOption {
  id: string;
  name: string;
}

const UNITS: BaseUnit[] = ["G", "ML", "PIECE"];

/** Creation OU modification d'un ingredient (un meme composant, deux modes). */
export function IngredientForm({
  ingredient,
  categories,
  basePath,
}: {
  ingredient?: IngredientDetail;
  categories: CategoryOption[];
  basePath: string;
}) {
  const router = useRouter();
  const online = useOnlineStatus();
  const editing = !!ingredient;

  const [name, setName] = useState(ingredient?.name ?? "");
  const [categoryId, setCategoryId] = useState(ingredient?.categoryId ?? "");
  const [baseUnit, setBaseUnit] = useState<BaseUnit>(ingredient?.baseUnit ?? "G");
  const [minStock, setMinStock] = useState(ingredient?.minStock ?? "0");
  const [expiryWarningDays, setExpiryWarningDays] = useState(String(ingredient?.expiryWarningDays ?? 7));
  const [location, setLocation] = useState(ingredient?.location ?? "");
  const [active, setActive] = useState(ingredient?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  /** Controle cote client avant d'envoyer (le serveur re-verifie tout). */
  function validate(): boolean {
    const local: Record<string, string> = {};
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 120) local.name = "Le nom doit contenir entre 2 et 120 caractères.";
    if (!/^\d{1,7}(\.\d{1,3})?$/.test(minStock)) local.minStock = "Nombre positif attendu (ex. 2.500).";
    const days = Number(expiryWarningDays);
    if (!Number.isInteger(days) || days < 0 || days > 365) local.expiryWarningDays = "Entre 0 et 365 jours.";
    if (location.length > 120) local.location = "120 caractères maximum.";
    setErrors(local);
    return Object.keys(local).length === 0;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    if (!validate()) return;

    setLoading(true);
    try {
      if (editing) {
        await api<IngredientView>(`/stock/ingredients/${ingredient.id}`, {
          method: "PATCH",
          body: {
            name: name.trim(),
            categoryId: categoryId || null,
            baseUnit,
            minStock,
            expiryWarningDays: Number(expiryWarningDays),
            location: location.trim() || null,
            active,
          },
        });
        setMessage({ tone: "success", text: "Ingrédient enregistré." });
        router.refresh();
      } else {
        const created = await api<IngredientView>("/stock/ingredients", {
          method: "POST",
          body: {
            name: name.trim(),
            categoryId: categoryId || undefined,
            baseUnit,
            minStock,
            expiryWarningDays: Number(expiryWarningDays),
            location: location.trim() || undefined,
          },
        });
        router.push(`/stock/ingredients/${created.id}?cree=1`);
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
        <div className="space-y-4">
          <Field id="name" label="Nom" error={errors.name} required hint="Nom tel qu'il apparaîtra dans les listes et les mouvements.">
            <input
              {...fieldA11y("name", errors.name, "hint")}
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              autoComplete="off"
            />
          </Field>

          <Field id="categoryId" label="Catégorie" error={errors.categoryId}>
            <select {...fieldA11y("categoryId", errors.categoryId)} className={inputClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Aucune catégorie</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>

          <Field
            id="baseUnit"
            label="Unité de base"
            error={errors.baseUnit}
            hint="Unité dans laquelle le stock est suivi (g, mL ou pièce). Le serveur la verrouille dès que des mouvements existent."
          >
            <select
              {...fieldA11y("baseUnit", errors.baseUnit, "hint")}
              className={inputClass}
              value={baseUnit}
              onChange={(e) => setBaseUnit(e.target.value as BaseUnit)}
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>{BASE_UNIT_LABELS[u]}</option>
              ))}
            </select>
          </Field>
        </div>
      </Card>

      <Card>
        <CardTitle>Seuils et suivi</CardTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="minStock" label="Seuil d'alerte" error={errors.minStock} hint={`Alerte « stock bas » en dessous de cette valeur (${BASE_UNIT_LABELS[baseUnit]}).`}>
            <input
              {...fieldA11y("minStock", errors.minStock, "hint")}
              className={inputClass}
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              inputMode="decimal"
              placeholder="0"
            />
          </Field>
          <Field id="expiryWarningDays" label="Alerte péremption (jours)" error={errors.expiryWarningDays} hint="Délai d'alerte avant la date de péremption des lots.">
            <input
              {...fieldA11y("expiryWarningDays", errors.expiryWarningDays, "hint")}
              className={inputClass}
              value={expiryWarningDays}
              onChange={(e) => setExpiryWarningDays(e.target.value)}
              inputMode="numeric"
            />
          </Field>
          <Field id="location" label="Emplacement" error={errors.location} hint="Réserve, chambre froide… (facultatif).">
            <input
              {...fieldA11y("location", errors.location, "hint")}
              className={inputClass}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              maxLength={120}
            />
          </Field>
          {editing && (
            <div className="space-y-1.5">
              <span className="block text-sm font-medium text-slate-800">État</span>
              <label className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3">
                <input type="checkbox" className="h-5 w-5 accent-brand-700" checked={active} onChange={(e) => setActive(e.target.checked)} />
                <span className="text-sm">Ingrédient actif</span>
              </label>
              <p className="text-xs text-slate-600">Un ingrédient archivé reste dans l’historique mais disparaît des formulaires.</p>
            </div>
          )}
        </div>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <LinkButton href={basePath} variant="secondary">
          Retour à la liste
        </LinkButton>
        <Button type="submit" loading={loading} disabled={!online}>
          {editing ? "Enregistrer" : "Créer l'ingrédient"}
        </Button>
      </div>
    </form>
  );
}
