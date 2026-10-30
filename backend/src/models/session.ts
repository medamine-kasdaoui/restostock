import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Session de connexion stockee en base. Le client garde un jeton aleatoire
 * dans un cookie httpOnly ; la base ne garde que son empreinte SHA-256.
 * Une fuite de la collection ne permet donc pas de se faire passer pour quelqu'un.
 * Port fidele de backend/src/auth/session.schema.ts.
 */
export const SessionSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    authVersion: { type: Number, default: 0 },
    tokenHash: { type: String, required: true, maxlength: 64, unique: true },
    userId: { type: String, required: true, maxlength: 36, index: true },
    // Organisation active ("contexte actif explicite"). Null pour l'admin technique ou avant le choix.
    membershipId: { type: String, default: null, maxlength: 36, index: true },
    expiresAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    // Une session revoquee reste en base pour la tracabilite, mais n'ouvre plus rien.
    revokedAt: { type: Date, default: null },
    userAgent: { type: String, default: null, maxlength: 255 },
    ip: { type: String, default: null, maxlength: 64 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'sessions', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

export type Session = InferSchemaType<typeof SessionSchema>;
export const SessionModel: Model<Session> = (models.Session as Model<Session>) || model<Session>('Session', SessionSchema);
