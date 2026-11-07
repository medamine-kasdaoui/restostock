import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { ContractType, LeaveStatus, LeaveType, ServiceSlot, ShiftStatus, StaffPosition } from '../lib/staff-core';

/**
 * Gestion du personnel (membre 1) : fiches, services planifies, pointages, conges.
 * Une personne est identifiee par son `membershipId` (son affectation dans CE restaurant),
 * jamais par un champ envoye par le navigateur. Toute table porte un organizationId indexe.
 * Les dates sont "AAAA-MM-JJ" et les heures "HH:MM" dans le fuseau du restaurant.
 */
const DATE = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };
const TIME = { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ };

/** Fiche complementaire d'un employe (le compte, le nom et le role restent dans users/memberships). */
export const StaffProfileSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    membershipId: { type: String, required: true, maxlength: 36 },
    position: { type: String, enum: Object.values(StaffPosition), required: true },
    contractType: { type: String, enum: Object.values(ContractType), required: true },
    hireDate: { ...DATE, default: null },
    /** Volume hebdomadaire du contrat (heures) : plafond des propositions de planning. */
    weeklyHours: { type: Number, required: true, min: 1, max: 60, default: 40 },
    /** Jours de conge paye accordes par an (null = valeur par defaut STAFF_RULES). */
    annualLeaveDays: { type: Number, min: 0, max: 60, default: null },
    notes: { type: String, maxlength: 500, default: null },
  },
  { timestamps: true, collection: 'staff_profiles', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
StaffProfileSchema.index({ organizationId: 1, membershipId: 1 }, { unique: true, name: 'uq_staff_profile_member' });

/** Service planifie pour une personne (ex. lundi midi, poste cuisine). */
export const StaffShiftSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36 },
    membershipId: { type: String, required: true, maxlength: 36 },
    date: { ...DATE, required: true },
    startTime: { ...TIME, required: true },
    endTime: { ...TIME, required: true },
    position: { type: String, enum: Object.values(StaffPosition), required: true },
    slot: { type: String, enum: Object.values(ServiceSlot), default: null },
    status: { type: String, enum: Object.values(ShiftStatus), default: ShiftStatus.PLANNED },
    note: { type: String, maxlength: 200, default: null },
    createdByUserId: { type: String, maxlength: 36, default: null },
    /** Rappel « pensez a pointer » deja envoye (un seul par service). */
    reminderSentAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'staff_shifts', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
StaffShiftSchema.index({ organizationId: 1, date: 1 }, { name: 'ix_staff_shift_org_date' });
StaffShiftSchema.index({ organizationId: 1, membershipId: 1, date: 1 }, { name: 'ix_staff_shift_member_date' });

/** Pointage : une ligne par session de presence (arrivee, puis depart). */
export const StaffTimeEntrySchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36 },
    membershipId: { type: String, required: true, maxlength: 36 },
    /** Jour de l'arrivee, dans le fuseau du restaurant. */
    date: { ...DATE, required: true },
    clockInAt: { type: Date, required: true },
    clockOutAt: { type: Date, default: null },
    /** Vrai tant que la session est en cours ; l'index unique ci-dessous interdit deux sessions ouvertes. */
    open: { type: Boolean, default: true },
    /** Rempli quand le patron corrige un pointage (obligatoire dans ce cas). */
    correctionNote: { type: String, maxlength: 200, default: null },
    correctedByUserId: { type: String, maxlength: 36, default: null },
  },
  { timestamps: true, collection: 'staff_time_entries', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
StaffTimeEntrySchema.index(
  { organizationId: 1, membershipId: 1, open: 1 },
  { unique: true, partialFilterExpression: { open: true }, name: 'uq_staff_time_open' },
);
StaffTimeEntrySchema.index({ organizationId: 1, date: 1 }, { name: 'ix_staff_time_org_date' });
StaffTimeEntrySchema.index({ organizationId: 1, membershipId: 1, clockInAt: -1 }, { name: 'ix_staff_time_member' });

/** Demande de conge ou d'absence, validee ou refusee par le patron. */
export const StaffLeaveSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36 },
    membershipId: { type: String, required: true, maxlength: 36 },
    type: { type: String, enum: Object.values(LeaveType), required: true },
    startDate: { ...DATE, required: true },
    endDate: { ...DATE, required: true },
    days: { type: Number, required: true, min: 1 },
    reason: { type: String, maxlength: 300, default: null },
    status: { type: String, enum: Object.values(LeaveStatus), default: LeaveStatus.PENDING },
    decidedByUserId: { type: String, maxlength: 36, default: null },
    decidedByName: { type: String, maxlength: 170, default: null },
    decidedAt: { type: Date, default: null },
    decisionNote: { type: String, maxlength: 300, default: null },
    // Quand l'employe a vu la decision (null = notification non lue).
    decisionSeenAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'staff_leaves', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
StaffLeaveSchema.index({ organizationId: 1, status: 1, startDate: 1 }, { name: 'ix_staff_leave_status' });
StaffLeaveSchema.index({ organizationId: 1, membershipId: 1, startDate: 1 }, { name: 'ix_staff_leave_member' });

export type StaffProfile = InferSchemaType<typeof StaffProfileSchema>;
export type StaffShift = InferSchemaType<typeof StaffShiftSchema>;
export type StaffTimeEntry = InferSchemaType<typeof StaffTimeEntrySchema>;
export type StaffLeave = InferSchemaType<typeof StaffLeaveSchema>;

export const StaffProfileModel: Model<StaffProfile> =
  (models.StaffProfile as Model<StaffProfile>) || model<StaffProfile>('StaffProfile', StaffProfileSchema);
export const StaffShiftModel: Model<StaffShift> =
  (models.StaffShift as Model<StaffShift>) || model<StaffShift>('StaffShift', StaffShiftSchema);
export const StaffTimeEntryModel: Model<StaffTimeEntry> =
  (models.StaffTimeEntry as Model<StaffTimeEntry>) || model<StaffTimeEntry>('StaffTimeEntry', StaffTimeEntrySchema);
export const StaffLeaveModel: Model<StaffLeave> =
  (models.StaffLeave as Model<StaffLeave>) || model<StaffLeave>('StaffLeave', StaffLeaveSchema);
