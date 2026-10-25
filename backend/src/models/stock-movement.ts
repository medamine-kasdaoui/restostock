import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

export enum MovementType {
  /** Reception fournisseur : cree ou remplit un lot. */
  ENTRY = 'ENTRY',
  /** Utilisation en cuisine. */
  EXIT = 'EXIT',
  /** Perte (peremption, casse, casse socio...). */
  LOSS = 'LOSS',
  /** Correction d'ecart d'inventaire (jamais une suppression). */
  CORRECTION = 'CORRECTION',
}

/** Sens d'une CORRECTION : obligatoire pour ce type, interdit pour les autres. */
export enum MovementDirection {
  INCREASE = 'INCREASE',
  DECREASE = 'DECREASE',
}

/** Qui ou quoi a produit le mouvement ; trace pour l'historique. */
export enum MovementSourceType {
  MANUAL = 'MANUAL',
  INVENTORY = 'INVENTORY',
  AI_SCAN = 'AI_SCAN',
}

/**
 * Journal immuable du stock : chaque ligne ajoute ou retire une quantite dans
 * un lot. Un mouvement valide N'EST JAMAIS supprime ni modifie : une erreur se
 * corrige par un mouvement CORRECTION qui le reference (Etape 4, RG-tracabilite).
 * Port fidele de backend/src/stock/stock-movement.schema.ts.
 */
export const StockMovementSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    // Toute table metier porte un organizationId indexe (INTEGRATION.md §3).
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    ingredientId: { type: String, required: true, maxlength: 36, index: true },
    // Lot concerne ; null en pratique jamais (meme les corrections visent un lot).
    lotId: { type: String, default: null, maxlength: 36, index: true },
    type: { type: String, enum: MovementType, required: true },
    /**
     * Quantite TOUJOURS positive (chaine decimale, RG-03) : le sens est porte par
     * `type` (ENTRY ajoute, EXIT/LOSS retirent) et, pour CORRECTION uniquement, par `direction`.
     */
    quantity: { type: String, required: true },
    // Sens d'une correction ; null pour tous les autres types de mouvement.
    direction: { type: String, enum: MovementDirection, default: null },
    // Obligatoire pour LOSS et CORRECTION : pourquoi ? qui a decide ?
    reason: { type: String, default: null, maxlength: 255 },
    sourceType: { type: String, enum: MovementSourceType, default: MovementSourceType.MANUAL },
    // Id du document source (inventaire, AIScan) quand sourceType n'est pas MANUAL.
    sourceId: { type: String, default: null, maxlength: 36 },
    // Mouvement corrige par celui-ci (type CORRECTION uniquement).
    correctsMovementId: { type: String, default: null, maxlength: 36 },
    /**
     * Cle d'idempotence fournie par le client : un double clic ou un rejeu reseau
     * rejoue la meme cle et le serveur repond sans creer de doublon (Etape 4).
     * L'index unique partiel ci-dessous joue le role de l'ancienne cle SQL :
     * plusieurs mouvements SANS cle coexistent, une seule ligne PAR cle.
     */
    idempotencyKey: { type: String, default: null, maxlength: 64 },
    createdBy: { type: String, required: true, maxlength: 36, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'stock_movements', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
StockMovementSchema.index(
  { organizationId: 1, idempotencyKey: 1 },
  {
    unique: true,
    name: 'uq_movement_idempotency',
    // Index partiel : les documents SANS cle (null) ne sont pas concernes,
    // comme dans MySQL ou NULL n'evacue pas l'unicite.
    partialFilterExpression: { idempotencyKey: { $exists: true, $ne: null } },
  },
);

export type StockMovement = InferSchemaType<typeof StockMovementSchema>;
export const StockMovementModel: Model<StockMovement> =
  (models.StockMovement as Model<StockMovement>) || model<StockMovement>('StockMovement', StockMovementSchema);
