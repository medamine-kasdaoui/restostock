import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Ligne d'un inventaire : le stock recalcule au moment du comptage, la
 * quantite comptee, l'ecart et le motif declare. La validation de l'inventaire
 * transforme chaque ecart non nul en mouvement CORRECTION (Etape 4).
 * Toutes les quantites sont des chaines decimales (RG-03).
 * Port fidele de backend/src/stock/inventory-line.schema.ts.
 */
export const InventoryLineSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    // Toute table metier porte un organizationId indexe (INTEGRATION.md §3).
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    inventoryId: { type: String, required: true, maxlength: 36, index: true },
    ingredientId: { type: String, required: true, maxlength: 36, index: true },
    // Stock recalcule au moment de la saisie (fige, jamais recalcule apres).
    theoreticalQty: { type: String, required: true },
    // Ce qui a ete compte physiquement, dans l'unite de base ; null = pas encore compte.
    countedQty: { type: String, default: null },
    // countedQty - theoreticalQty : negatif = manquant, positif = surplus ; null tant que non compte.
    difference: { type: String, default: null },
    // Motif declare quand l'ecart est non nul (obligatoire a la validation).
    reason: { type: String, default: null, maxlength: 255 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'inventory_lines', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
InventoryLineSchema.index({ inventoryId: 1, ingredientId: 1 }, { unique: true, name: 'uq_inventory_line_ingredient' });

export type InventoryLine = InferSchemaType<typeof InventoryLineSchema>;
export const InventoryLineModel: Model<InventoryLine> =
  (models.InventoryLine as Model<InventoryLine>) || model<InventoryLine>('InventoryLine', InventoryLineSchema);
