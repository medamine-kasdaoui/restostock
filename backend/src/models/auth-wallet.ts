import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Connexion avec MetaMask : compte Ethereum lie a UN utilisateur (et un seul
 * compte par utilisateur). Le lien est prouve par une signature.
 * Distinct de trace_wallets, qui lie un compte a une ORGANISATION pour Trace.
 */
const schema = new Schema({
  _id: { type: String, required: true }, // adresse au format checksum (EIP-55)
  userId: { type: String, required: true, unique: true },
}, { timestamps: true, collection: 'auth_wallets' });

export type AuthWallet = InferSchemaType<typeof schema>;
export const AuthWalletModel: Model<AuthWallet> = (models.AuthWallet as Model<AuthWallet>) || model('AuthWallet', schema);
