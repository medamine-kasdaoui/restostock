import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Message « Sign-In with Ethereum » (EIP-4361) en attente de signature.
 * Usage unique (supprime a la verification) et expire apres 5 minutes :
 * une signature interceptee ne peut pas etre rejouee.
 */
const schema = new Schema({
  _id: { type: String, required: true }, // nonce
  address: { type: String, required: true },
  purpose: { type: String, enum: ['LOGIN', 'LINK'], required: true },
  /** LINK : utilisateur connecte qui demande la liaison. */
  userId: { type: String, default: null },
  message: { type: String, required: true },
  expiresAt: { type: Date, required: true },
}, { collection: 'auth_wallet_challenges' });
// MongoDB supprime lui-meme les messages expires.
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type WalletChallenge = InferSchemaType<typeof schema>;
export const WalletChallengeModel: Model<WalletChallenge> = (models.WalletChallenge as Model<WalletChallenge>) || model('WalletChallenge', schema);
