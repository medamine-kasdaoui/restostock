import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { MembershipRole } from '../lib/permissions';

export const MembershipStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
} as const;
export type MembershipStatus = (typeof MembershipStatus)[keyof typeof MembershipStatus];

/**
 * "Affectation" du cahier des charges : quel role une personne a dans quelle
 * organisation. C'est ici que le patron suspend un employe sans toucher a ses
 * eventuels autres emplois.
 * Port fidele de backend/src/users/membership.schema.ts.
 */
export const MembershipSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    userId: { type: String, required: true, maxlength: 36, index: true },
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    role: { type: String, enum: Object.values(MembershipRole), required: true },
    // Permissions deleguees en plus du role (liste blanche dans permissions.ts).
    delegations: { type: [String], default: [] },
    archivedAt: { type: Date, default: null },
    status: { type: String, enum: Object.values(MembershipStatus), default: MembershipStatus.ACTIVE },
  },
  { timestamps: true, collection: 'memberships', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
// Une seule affectation par (personne, organisation) — meme regle que l'ancienne cle unique SQL.
MembershipSchema.index({ userId: 1, organizationId: 1 }, { unique: true, name: 'uq_membership_user_org' });

export type Membership = InferSchemaType<typeof MembershipSchema>;
export const MembershipModel: Model<Membership> =
  (models.Membership as Model<Membership>) || model<Membership>('Membership', MembershipSchema);
