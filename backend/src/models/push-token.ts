import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Jeton FCM d'un appareil (navigateur) : permet d'envoyer une notification push a une personne.
 * Un jeton = un navigateur ; une personne peut en avoir plusieurs (telephone + ordinateur).
 * Le jeton est un secret d'appareil : jamais renvoye par l'API, jamais journalise.
 */
export const PushTokenSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    userId: { type: String, required: true, maxlength: 36, index: true },
    organizationId: { type: String, required: true, maxlength: 36 },
    token: { type: String, required: true, maxlength: 4096 },
    platform: { type: String, enum: ['web', 'android'], default: 'web' },
    userAgent: { type: String, maxlength: 300, default: null },
    lastSeenAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true, collection: 'push_tokens' },
);
PushTokenSchema.index({ token: 1 }, { unique: true, name: 'uq_push_token' });

export type PushToken = InferSchemaType<typeof PushTokenSchema>;
export const PushTokenModel: Model<PushToken> =
  (models.PushToken as Model<PushToken>) || model<PushToken>('PushToken', PushTokenSchema);
