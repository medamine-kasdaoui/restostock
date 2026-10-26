import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/** Réservation d'une mutation pour que les rejoués hors ligne ne doublonnent jamais les écritures. */
const schema = new Schema({
  userId: { type: String, required: true, index: true },
  organizationScope: { type: String, required: true },
  key: { type: String, required: true, maxlength: 100 },
  requestHash: { type: String, required: true, maxlength: 64 },
  state: { type: String, enum: ['PROCESSING', 'COMPLETED'], required: true, default: 'PROCESSING' },
  expiresAt: { type: Date, required: true },
}, { timestamps: true, collection: 'idempotency_records' });

schema.index({ userId: 1, organizationScope: 1, key: 1 }, { unique: true, name: 'uq_idempotency_actor_key' });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'ttl_idempotency_records' });

export type IdempotencyRecord = InferSchemaType<typeof schema>;
export const IdempotencyRecordModel: Model<IdempotencyRecord> =
  (models.IdempotencyRecord as Model<IdempotencyRecord>) || model<IdempotencyRecord>('IdempotencyRecord', schema);
