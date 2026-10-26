import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { BaseUnit } from '../lib/units';

/**
 * Ingredient suivi en stock. Le stock LUI-MEME n'est jamais stocke ici : il
 * est recalcule a chaque demande depuis les mouvements valides et les lots
 * utilisables (fiabilite, Etape 4). Seuls les seuils et les reperes vivent ici.
 * Port fidele de backend/src/stock/ingredient.schema.ts.
 */
export const IngredientSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    // Toute table metier porte un organizationId indexe (INTEGRATION.md §3).
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    name: { type: String, required: true, maxlength: 120 },
    // Identifiant fournisseur facultatif utilisé par la marketplace pour relier les réceptions à cet ingrédient.
    supplierProductId: { type: String, default: null, maxlength: 36, index: true },
    // Categorie facultative ; une categorie d'un AUTRE restaurant est refusee en service.
    categoryId: { type: String, default: null, maxlength: 36, index: true },
    // Unite de stockage : G, ML ou PIECE. Masse et volume ne sont jamais melanges.
    baseUnit: { type: String, enum: BaseUnit, required: true },
    // Seuil d'alerte de rupture, dans l'unite de base ; CHAINE decimale (RG-03).
    minStock: { type: String, required: true, default: '0.000' },
    // Jours avant peremption a partir desquels une alerte s'affiche.
    expiryWarningDays: { type: Number, required: true, default: 7 },
    // Emplacement physique libre (chambre froide A, epicerie B...).
    location: { type: String, default: null, maxlength: 120 },
    // Archivage logique : un ingredient avec des mouvements ne disparait jamais.
    active: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'ingredients', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
IngredientSchema.index({ organizationId: 1, name: 1 }, { unique: true, name: 'uq_ingredient_org_name' });
IngredientSchema.index({ organizationId: 1, supplierProductId: 1 }, { unique: true, partialFilterExpression: { supplierProductId: { $type: 'string' } }, name: 'uq_ingredient_supplier_product' });

export type Ingredient = InferSchemaType<typeof IngredientSchema>;
export const IngredientModel: Model<Ingredient> =
  (models.Ingredient as Model<Ingredient>) || model<Ingredient>('Ingredient', IngredientSchema);
