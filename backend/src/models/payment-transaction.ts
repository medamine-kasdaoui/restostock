import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Transaction de paiement en ligne (espace client).
 * Trace COMPLETE de chaque tentative : identifiant, montant, devise,
 * statut, dates et reference de la passerelle.
 * REGLE DE SECURITE : ce modele ne contient AUCUNE donnee de carte
 * (numero, cvv, date de validite) — la saisie se fait exclusivement
 * sur la page hebergee de la passerelle.
 */
export const PaymentTransactionStatus = {
  /** Commande creee, redirection vers la passerelle en cours. */
  INITIATED: 'INITIATED',
  /** Webhook confirme : paiement regle. */
  SUCCEEDED: 'SUCCEEDED',
  /** Echec confirme (ou tentative abandonnee). */
  FAILED: 'FAILED',
  /** Lien de paiement expire sans paiement. */
  EXPIRED: 'EXPIRED',
} as const;
export type PaymentTransactionStatus = (typeof PaymentTransactionStatus)[keyof typeof PaymentTransactionStatus];

export const PaymentTransactionSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    orderId: { type: String, required: true, maxlength: 36, index: true },
    customerId: { type: String, required: true, maxlength: 36, index: true },
    amount: { type: Number, required: true }, // montant en TND (meme convention que Order.total)
    currency: { type: String, required: true, maxlength: 3, default: 'TND' },
    status: { type: String, enum: Object.values(PaymentTransactionStatus), default: PaymentTransactionStatus.INITIATED, index: true },
    provider: { type: String, enum: ['mock', 'konnect', 'paymee'], required: true },
    // Reference de la passerelle (paymentRef Konnect, token Paymee, reference mock). Unique : un webhook duplique est ignore.
    providerReference: { type: String, required: true, maxlength: 120, unique: true },
    failureReason: { type: String, maxlength: 500, default: null },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'payment_transactions' },
);

// Une seule tentative OUVERTE par commande (double clic simultane = course tranchee par l'index).
PaymentTransactionSchema.index(
  { orderId: 1 },
  { unique: true, partialFilterExpression: { status: 'INITIATED' }, name: 'uq_payment_txn_open' },
);

export type PaymentTransaction = InferSchemaType<typeof PaymentTransactionSchema>;
export const PaymentTransactionModel: Model<PaymentTransaction> =
  (models.PaymentTransaction as Model<PaymentTransaction>) || model<PaymentTransaction>('PaymentTransaction', PaymentTransactionSchema);
