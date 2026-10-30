import { Schema, model, models, type Model } from 'mongoose';

/** Compteurs persistants (budget d'e-mails de recuperation par adresse et par heure), purges par TTL. */
const schema = new Schema(
  {
    _id: { type: String, required: true },
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { collection: 'public_api_rate_limits' },
);
export const PublicRateLimitModel: Model<{ _id: string; count: number; expiresAt: Date }> =
  (models.PublicRateLimit as never) || model('PublicRateLimit', schema);
