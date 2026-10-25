import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

export enum AlertType {
  /** Stock sous le seuil minStock. */
  LOW_STOCK = 'LOW_STOCK',
  /** Stock a zero : rupture. */
  OUT_OF_STOCK = 'OUT_OF_STOCK',
  /** Lot arrivant a expiration dans expiryWarningDays jours. */
  EXPIRY_SOON = 'EXPIRY_SOON',
  /** Lot perime mais encore en stock. */
  EXPIRED = 'EXPIRED',
}

export enum AlertStatus {
  /** A traiter. */
  OPEN = 'OPEN',
  /** Prise en compte (commande passee, lot jete...). */
  RESOLVED = 'RESOLVED',
}

/**
 * Alerte generee par le recalcul du stock (seuil, peremption). Une seule
 * alerte OUVERTE par (ingredient, type) : regle en SERVICE dans la transaction
 * d'evaluation (pas de contrainte d'index, car l'historique garde les alertes
 * RESOLVED precedentes). L'etat RESOLVED conserve l'historique.
 * Port fidele de backend/src/stock/stock-alert.schema.ts.
 */
export const StockAlertSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    // Toute table metier porte un organizationId indexe (INTEGRATION.md §3).
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    ingredientId: { type: String, required: true, maxlength: 36, index: true },
    // Lot concerne pour les alertes de peremption.
    lotId: { type: String, default: null, maxlength: 36 },
    type: { type: String, enum: AlertType, required: true },
    // Message en francais genere au moment du declenchement.
    message: { type: String, required: true, maxlength: 255 },
    status: { type: String, enum: AlertStatus, default: AlertStatus.OPEN },
    resolvedBy: { type: String, default: null, maxlength: 36 },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'stock_alerts', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
StockAlertSchema.index({ ingredientId: 1, type: 1, status: 1 }, { name: 'idx_alert_ingredient_type_status' });
StockAlertSchema.index({ organizationId: 1, status: 1 }, { name: 'idx_alert_org_status' });

export type StockAlert = InferSchemaType<typeof StockAlertSchema>;
export const StockAlertModel: Model<StockAlert> =
  (models.StockAlert as Model<StockAlert>) || model<StockAlert>('StockAlert', StockAlertSchema);
