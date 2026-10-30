import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * File privee des e-mails de recuperation du mot de passe. Le contenu est chiffre
 * (MAIL_ENCRYPTION_KEY) et la ligne est purgee automatiquement apres 24 h.
 */
export const PasswordRecoveryMailSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    kind: { type: String, enum: ['RESET', 'CHANGED'], required: true },
    userId: { type: String, default: null, maxlength: 36 },
    emailPayload: { type: String, required: true, select: false },
    preparedPayload: { type: String, select: false },
    tokenHash: { type: String, select: false },
    status: { type: String, enum: ['QUEUED', 'PROCESSING', 'DEMO', 'SENT', 'DONE', 'FAILED'], default: 'QUEUED', index: true },
    attempts: { type: Number, default: 0 },
    lockedAt: Date,
    expiresAt: { type: Date, default: () => new Date(Date.now() + 24 * 3600_000), index: { expireAfterSeconds: 0 } },
  },
  { timestamps: true, collection: 'password_recovery_mails', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

export type PasswordRecoveryMail = InferSchemaType<typeof PasswordRecoveryMailSchema>;
export const PasswordRecoveryMailModel: Model<PasswordRecoveryMail> =
  (models.PasswordRecoveryMail as Model<PasswordRecoveryMail>) ||
  model<PasswordRecoveryMail>('PasswordRecoveryMail', PasswordRecoveryMailSchema);
