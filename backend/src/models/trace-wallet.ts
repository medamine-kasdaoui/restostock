import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Compte MetaMask d'une organisation pour RestoStock Trace (un par organisation).
 * Le lien est prouve par une signature du message de liaison.
 */
const schema = new Schema({
  _id: { type: String, required: true }, // organizationId
  /** Adresse au format checksum (EIP-55). */
  address: { type: String, required: true, unique: true },
  linkedBy: { type: String, required: true },
}, { timestamps: true, collection: 'trace_wallets' });

export type TraceWallet = InferSchemaType<typeof schema>;
export const TraceWalletModel: Model<TraceWallet> = (models.TraceWallet as Model<TraceWallet>) || model('TraceWallet', schema);
