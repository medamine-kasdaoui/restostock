import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Chaque tentative de connexion. Sert a limiter les essais (NFR-05) et a
 * afficher les echecs recents sur le tableau de bord. Jamais de mot de passe ici.
 * `_id` auto (ObjectId) : cette table est un journal, aucun identifiant expose.
 * Port fidele de backend/src/auth/login-attempt.schema.ts.
 */
export const LoginAttemptSchema = new Schema(
  {
    email: { type: String, required: true, maxlength: 160, index: true },
    // Rempli quand l'e-mail correspond a un compte : permet de compter par organisation.
    userId: { type: String, default: null, maxlength: 36 },
    ip: { type: String, default: null, maxlength: 64, index: true },
    success: { type: Boolean, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'login_attempts', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
// Index composes pour les compteurs glissants par fenetre (email/ip + date).
LoginAttemptSchema.index({ email: 1, createdAt: -1 }, { name: 'idx_login_attempt_email_date' });
LoginAttemptSchema.index({ ip: 1, createdAt: -1 }, { name: 'idx_login_attempt_ip_date' });

export type LoginAttempt = InferSchemaType<typeof LoginAttemptSchema>;
export const LoginAttemptModel: Model<LoginAttempt> =
  (models.LoginAttempt as Model<LoginAttempt>) || model<LoginAttempt>('LoginAttempt', LoginAttemptSchema);
