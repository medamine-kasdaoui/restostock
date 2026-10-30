import mongoose, { Schema } from 'mongoose';
const schema = new Schema({
  kind: { type: String, enum: ['RESET', 'CHANGED'], required: true },
  userId: { type: String, default: null },
  emailPayload: { type: String, required: true, select: false },
  preparedPayload: { type: String, select: false },
  tokenHash: { type: String, select: false },
  status: { type: String, enum: ['QUEUED','PROCESSING','DEMO','SENT','DONE','FAILED'], default: 'QUEUED', index: true },
  attempts: { type: Number, default: 0 }, lockedAt: Date,
  expiresAt: { type: Date, default: () => new Date(Date.now() + 24 * 3600000), index: { expireAfterSeconds: 0 } },
}, { timestamps: true, collection: 'password_recovery_mails' });
export const PasswordRecoveryMail = mongoose.models.PasswordRecoveryMail ?? mongoose.model('PasswordRecoveryMail', schema);
