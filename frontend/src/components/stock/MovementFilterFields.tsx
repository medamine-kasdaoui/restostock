"use client";

import { useState } from "react";
import { inputClass } from "../ui/Field";
import { IngredientPicker } from "./IngredientPicker";
import { MOVEMENT_TYPE_LABELS, type MovementType } from "@/lib/stock";

const TYPES: MovementType[] = ["ENTRY", "EXIT", "LOSS", "CORRECTION"];

interface Props {
  initialType?: string;
  initialIngredientId?: string;
}

/**
 * Filtres du journal des mouvements (Etape 8). Le formulaire reste un GET
 * natif (URL partageable) : le IngredientPicker alimente un champ caché
 * `ingredientId` qui part vers le serveur a la soumission. Avant, ce filtre
 * demandait de coller un UUID a la main dans un champ invisible.
 */
export function MovementFilterFields({ initialType, initialIngredientId }: Props) {
  const [type, setType] = useState(initialType ?? "");
  const [ingredientId, setIngredientId] = useState(initialIngredientId ?? "");

  return (
    <>
      <label className="sr-only" htmlFor="type">Type</label>
      <select id="type" name="type" className={inputClass} value={type} onChange={(e) => setType(e.target.value)}>
        <option value="">Tous les types</option>
        {TYPES.map((t) => (
          <option key={t} value={t}>{MOVEMENT_TYPE_LABELS[t]}</option>
        ))}
      </select>

      <label className="sr-only" htmlFor="ingredient-filter">Ingrédient</label>
      <IngredientPicker
        id="ingredient-filter"
        value={ingredientId}
        initialIngredientId={initialIngredientId}
        onPick={(ing) => setIngredientId(ing?.id ?? "")}
      />
      {/* Champ soumis au serveur : le picker ne fait que l'affichage. */}
      <input type="hidden" name="ingredientId" value={ingredientId} />
    </>
  );
}
