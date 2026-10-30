import mongoose, { Schema } from 'mongoose';
import { randomUUID } from 'node:crypto';
const registrationSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true },
  firstName: { type: String, required: true }, lastName: { type: String, required: true },
  type: { type: String, enum: ['RESTAURANT', 'SUPPLIER'], required: true },
  organizationName: { type: String, required: true }, phone: String, address: String, activity: String,
  supplierProfile: { type: new Schema({ deliveryZones: String, paymentMethods: [String] }, { _id: false }), default: null },
  status: { type: String, enum: ['PENDING', 'REJECTED', 'AWAITING_PAYMENT', 'PROCESSING', 'ACTIVE'], default: 'PENDING', index: true },
  decisionPayload: { type: String, select: false },
  reason: String, decidedByUserId: String, decidedAt: Date,
  paymentTokenHash: { type: String, select: false, index: true }, paymentExpiresAt: Date,
  processingAt: Date, paidAt: Date,
  provisionUserId: { type: String, default: () => randomUUID() },
  provisionOrganizationId: { type: String, default: () => randomUUID() },
  provisionMembershipId: { type: String, default: () => randomUUID() },
  passwordHash: { type: String, select: false }, credentialPayload: { type: String, select: false },
}, { timestamps: true, collection: 'registrations' });
const mailSchema = new Schema({
  key: { type: String, unique: true, required: true }, registrationId: { type: Schema.Types.ObjectId, required: true },
  to: { type: String, required: true }, subject: { type: String, required: true }, payload: { type: String, required: true, select: false },
  status: { type: String, enum: ['QUEUED', 'SENDING', 'DEMO', 'SENT', 'FAILED'], default: 'QUEUED' },
  lastError: String, sentAt: Date, lockedAt: Date,
}, { timestamps: true, collection: 'onboarding_mails' });
export const Registration = mongoose.models.Registration ?? mongoose.model('Registration', registrationSchema);
export const OnboardingMail = mongoose.models.OnboardingMail ?? mongoose.model('OnboardingMail', mailSchema);
