import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Identite d'une personne. Le role n'est PAS ici : il depend de l'organisation
 * (collection memberships), car une personne peut travailler pour plusieurs
 * organisations.
 * MongoDB : `_id` est un UUID v4 en chaine (pas d'ObjectId) pour preserver le
 * contrat de l'API (routes :uuid) et les URL du frontend.
 * Port fidele de backend/src/users/user.schema.ts (meme collection, memes champs).
 */
export const UserSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    // Toujours enregistre en minuscules pour que la connexion ne depende pas de la casse.
    email: { type: String, required: true, maxlength: 160, unique: true, lowercase: true, trim: true },
    // Empreinte bcrypt : le mot de passe lui-meme n'est jamais stocke. Jamais seleccione par defaut.
    passwordHash: { type: String, required: true, maxlength: 100, select: false },
    firstName: { type: String, required: true, maxlength: 80 },
    lastName: { type: String, required: true, maxlength: 80 },
    phone: { type: String, default: null, maxlength: 30 },
    // Compte de la table users utilise par l'espace client (meme table, meme
    // bcrypt, meme session) : CLIENT = aucun membership, aucun droit equipe.
    accountType: { type: String, enum: ['STAFF', 'CLIENT'], default: 'STAFF', required: true },
    // Coordonnees de livraison/rendez-vous d'un client (optionnel).
    address: { type: String, default: null, maxlength: 255 },
    // Admin technique de la plateforme. Jamais modifiable par l'API : uniquement par le seed.
    isPlatformAdmin: { type: Boolean, default: false },
    // Desactivation globale du compte (toutes organisations).
    isActive: { type: Boolean, default: true },
    // Vrai quand le mot de passe a ete choisi par quelqu'un d'autre (creation de compte).
    mustChangePassword: { type: Boolean, default: false },
    authVersion: { type: Number, default: 0 },
    registrationId: { type: String, default: null },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'users', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

export type User = InferSchemaType<typeof UserSchema>;
export const UserModel: Model<User> = (models.User as Model<User>) || model<User>('User', UserSchema);
