import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

export enum LotStatus {
  /** Disponible a la consommation. */
  ACTIVE = 'ACTIVE',
  /** Epuise par les sorties. */
  CONSUMED = 'CONSUMED',
  /** Perime : ne doit plus etre utilise. */
  EXPIRED = 'EXPIRED',
  /** Jetee (perte, casse...). */
  DISCARDED = 'DISCARDED',
}

/**
 * Lot physiquement recu d'un fournisseur. Un mouvement d'ENTREE cree ou
 * remplit un lot ; les sorties le consomment (FEFO : plus ancienne peremption
 * d'abord, decide en service). Les quantites sont des chaines decimales (RG-03).
 * Port fidele de backend/src/stock/stock-lot.schema.ts.
 */
export const StockLotSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    // Toute table metier porte un organizationId indexe (INTEGRATION.md §3).
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    ingredientId: { type: String, required: true, maxlength: 36, index: true },
    // Numero de lot du fournisseur ; auto-genere si la facture n'en indique pas.
    lotNumber: { type: String, required: true, maxlength: 60 },
    // Quantite recue a l'entree, dans l'unite de base de l'ingredient.
    receivedQty: { type: String, required: true },
    // Quantite restante recalculee depuis les mouvements valides (Etape 4) ; CACHE tenu en transaction.
    remainingQty: { type: String, required: true, default: '0.000' },
    // Cout unitaire dans la devise du restaurant (decimale en chaine, jamais float).
    unitCost: { type: String, default: null },
    receivedAt: { type: Date, default: null },
    // Date de peremption affichee sur les bons de livraison ; null si inconnue.
    expiryDate: { type: Date, default: null, index: true },
    status: { type: String, enum: LotStatus, default: LotStatus.ACTIVE },
  },
  { timestamps: true, collection: 'stock_lots', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
// Un seul lot par (ingredient, numero) — meme regle que l'ancienne cle unique SQL.
StockLotSchema.index({ ingredientId: 1, lotNumber: 1 }, { unique: true, name: 'uq_lot_ingredient_number' });

export type StockLot = InferSchemaType<typeof StockLotSchema>;
export const StockLotModel: Model<StockLot> = (models.StockLot as Model<StockLot>) || model<StockLot>('StockLot', StockLotSchema);
