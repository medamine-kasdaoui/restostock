import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Inscription publique d'un responsable (Restaurant ou Fournisseur) :
 * demande -> decision du super administrateur -> paiement de demonstration -> acces actifs.
 * Aucun compte n'existe tant que la demande n'est pas payee (voir services/onboarding.ts).
 */
export const RegistrationStatus = {
  PENDING: 'PENDING',
  REJECTED: 'REJECTED',
  AWAITING_PAYMENT: 'AWAITING_PAYMENT',
  PROCESSING: 'PROCESSING',
  ACTIVE: 'ACTIVE',
} as const;
export type RegistrationStatus = (typeof RegistrationStatus)[keyof typeof RegistrationStatus];

const uuid = () => randomUUID();

export const RegistrationSchema = new Schema(
  {
    _id: { type: String, default: uuid },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 160 },
    firstName: { type: String, required: true, maxlength: 80 },
    lastName: { type: String, required: true, maxlength: 80 },
    type: { type: String, enum: ['RESTAURANT', 'SUPPLIER'], required: true },
    organizationName: { type: String, required: true, maxlength: 120 },
    phone: { type: String, default: null, maxlength: 30 },
    address: { type: String, default: null, maxlength: 300 },
    activity: { type: String, default: null, maxlength: 120 },
    status: { type: String, enum: Object.values(RegistrationStatus), default: RegistrationStatus.PENDING, index: true },
    // E-mail de decision (accepte / refuse), chiffre AES-256-GCM.
    decisionPayload: { type: String, select: false },
    reason: { type: String, default: null, maxlength: 500 },
    decidedByUserId: { type: String, default: null, maxlength: 36 },
    decidedAt: Date,
    // Seule l'empreinte du lien de paiement est conservee.
    paymentTokenHash: { type: String, select: false, index: true },
    paymentExpiresAt: Date,
    processingAt: Date,
    paidAt: Date,
    // Identifiants prepares a l'avance : un paiement repete ou repris ne cree jamais de doublon.
    provisionUserId: { type: String, default: uuid },
    provisionOrganizationId: { type: String, default: uuid },
    provisionMembershipId: { type: String, default: uuid },
    passwordHash: { type: String, select: false },
    credentialPayload: { type: String, select: false },
  },
  { timestamps: true, collection: 'registrations', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

export const OnboardingMailSchema = new Schema(
  {
    _id: { type: String, default: uuid },
    key: { type: String, unique: true, required: true },
    registrationId: { type: String, required: true, maxlength: 36 },
    to: { type: String, required: true },
    subject: { type: String, required: true },
    payload: { type: String, required: true, select: false },
    status: { type: String, enum: ['QUEUED', 'SENDING', 'DEMO', 'SENT', 'FAILED'], default: 'QUEUED' },
    lastError: String,
    sentAt: Date,
    lockedAt: Date,
  },
  { timestamps: true, collection: 'onboarding_mails', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

export type Registration = InferSchemaType<typeof RegistrationSchema>;
export const RegistrationModel: Model<Registration> =
  (models.Registration as Model<Registration>) || model<Registration>('Registration', RegistrationSchema);
export const OnboardingMailModel =
  (models.OnboardingMail as Model<InferSchemaType<typeof OnboardingMailSchema>>) ||
  model('OnboardingMail', OnboardingMailSchema);
