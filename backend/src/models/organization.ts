import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { OrganizationType } from '../lib/permissions';

export const OrganizationStatus = {
  /** Fournisseur cree mais pas encore valide par l'admin technique (B2B-01). */
  PENDING: 'PENDING',
  REJECTED: 'REJECTED',
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
} as const;
export type OrganizationStatus = (typeof OrganizationStatus)[keyof typeof OrganizationStatus];

/** Modes de paiement acceptes par un fournisseur (B2B-01, relus par l'admin). */
export enum PaymentMethod {
  CASH = 'CASH',
  ONLINE = 'ONLINE',
}

/** Informations demandees a l'inscription d'un fournisseur (B2B-01). */
export interface SupplierProfile {
  /** Zones desservies, en texte libre (ex. "Tunis, Ariana, Ben Arous"). */
  deliveryZones: string;
  paymentMethods: PaymentMethod[];
}

/**
 * Unite d'isolation des donnees (ACC-02) : un restaurant ou un fournisseur.
 * Toutes les tables metier des coequipiers porteront un organizationId.
 * Port fidele de backend/src/organizations/organization.schema.ts.
 */
export const OrganizationSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    type: { type: String, enum: Object.values(OrganizationType), required: true, index: true },
    name: { type: String, required: true, maxlength: 120 },
    status: { type: String, enum: Object.values(OrganizationStatus), default: OrganizationStatus.ACTIVE, index: true },
    // Motif obligatoire d'une suspension, conserve pour l'historique.
    statusReason: { type: String, default: null, maxlength: 255 },
    // Activite du fournisseur (boucher, fromager...) ; vide pour un restaurant.
    activity: { type: String, default: null, maxlength: 120 },
    contactEmail: { type: String, default: null, maxlength: 160 },
    phone: { type: String, default: null, maxlength: 30 },
    address: { type: String, default: null, maxlength: 255 },
    /**
     * Identifiant lisible dans l'URL du menu public (/m/:slug, ex. le-jasmin).
     * Genere a la creation d'un restaurant ; null pour un fournisseur.
     * sparse : seuls les restaurants ont un slug, l'unicite ne s'applique qu'a eux.
     */
    slug: { type: String, lowercase: true, trim: true, default: null, maxlength: 80 },
    /**
     * Profil fournisseur (B2B-01) : zones livrees et modes de paiement acceptes.
     * Null pour un restaurant. Relu et valide par l'admin technique.
     */
    supplierProfile: {
      type: new Schema(
        {
          deliveryZones: { type: String, required: true, maxlength: 255 },
          paymentMethods: { type: [String], enum: Object.values(PaymentMethod), required: true },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true, collection: 'organizations', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
OrganizationSchema.index(
  { slug: 1 },
  { unique: true, partialFilterExpression: { slug: { $type: 'string' } }, name: 'uq_organizations_slug' },
);

/** "Le Jasmin" -> "le-jasmin" (sans accents, minuscules, tirets). */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

/** Fuseau horaire par defaut d'un restaurant (module Commandes, businessDate). */
export const DEFAULT_TIMEZONE = 'Africa/Tunis';

export type Organization = InferSchemaType<typeof OrganizationSchema>;
export const OrganizationModel: Model<Organization> =
  (models.Organization as Model<Organization>) || model<Organization>('Organization', OrganizationSchema);
