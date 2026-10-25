import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

export enum InventoryStatus {
  /** Comptage en cours. */
  IN_PROGRESS = 'IN_PROGRESS',
  /** Ecarts valides : les corrections de stock sont generees. */
  VALIDATED = 'VALIDATED',
  /** Abandonne avant validation ; aucun mouvement n'en decoule. */
  CANCELLED = 'CANCELLED',
}

/**
 * Inventaire physique d'un restaurant : un comptage ouvert a un instant T.
 * Les lignes (InventoryLine) figent la quantite theorique au moment du
 * comptage pour que la validation reste reproductible meme si le stock bouge.
 * Port fidele de backend/src/stock/inventory.schema.ts.
 */
export const InventorySchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    // Toute table metier porte un organizationId indexe (INTEGRATION.md §3).
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    // Un seul inventaire en cours par restaurant (verrouille en service).
    status: { type: String, enum: InventoryStatus, default: InventoryStatus.IN_PROGRESS, index: true },
    // Libelle libre : "Inventaire mars - chambre froide".
    label: { type: String, default: null, maxlength: 160 },
    createdBy: { type: String, required: true, maxlength: 36 },
    validatedBy: { type: String, default: null, maxlength: 36 },
    validatedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'inventories', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
InventorySchema.index({ organizationId: 1, status: 1 }, { name: 'idx_inventory_org_status' });
// UN SEUL inventaire en cours par restaurant : garantie au niveau base, la
// verification de service restant en place pour le message metier clair.
InventorySchema.index(
  { organizationId: 1 },
  {
    unique: true,
    name: 'uq_inventory_open_per_org',
    partialFilterExpression: { status: 'IN_PROGRESS' },
  },
);

export type Inventory = InferSchemaType<typeof InventorySchema>;
export const InventoryModel: Model<Inventory> =
  (models.Inventory as Model<Inventory>) || model<Inventory>('Inventory', InventorySchema);
