import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Categorie d'ingredients (legumes, viandes, epices...). Propriete du
 * restaurant : le meme nom peut exister dans un autre restaurant.
 * Port fidele de backend/src/stock/category.schema.ts.
 */
export const CategorySchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    // Toute table metier porte un organizationId indexe (INTEGRATION.md §3).
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    name: { type: String, required: true, maxlength: 80 },
    description: { type: String, default: null, maxlength: 255 },
    // Archivage logique : on ne supprime jamais une categorie utilisee.
    active: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'stock_categories', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
CategorySchema.index({ organizationId: 1, name: 1 }, { unique: true, name: 'uq_category_org_name' });

export type Category = InferSchemaType<typeof CategorySchema>;
export const CategoryModel: Model<Category> =
  (models.Category as Model<Category>) || model<Category>('Category', CategorySchema);
