import { Schema, model, models, type Model } from 'mongoose';

export interface OpeningHoursDay {
  /** 0 = lundi ... 6 = dimanche */
  day: number;
  closed: boolean;
  /** Format HH:mm, heure locale du restaurant. */
  open: string;
  close: string;
}

export interface ServiceModes {
  onSite: boolean;
  takeaway: boolean;
  delivery: boolean;
}

/**
 * Parametres d'un restaurant (PAT-04, RG-03). Un document par restaurant,
 * cree en meme temps que l'organisation ; `_id` = organizationId (cle naturelle).
 * Port fidele de backend/src/settings/restaurant-settings.schema.ts.
 */
export const RestaurantSettingsSchema = new Schema(
  {
    // _id reutilise l'identifiant de l'organisation : un seul document possible par construction.
    _id: { type: String, required: true },
    // Fuseau IANA, ex. Africa/Tunis : les dates sont stockees en UTC et affichees dans ce fuseau.
    timezone: { type: String, required: true, maxlength: 60 },
    // Code ISO 4217, une seule devise par etablissement en P1 (RG-03).
    currency: { type: String, required: true, maxlength: 3 },
    // Nombre de decimales pour l'arrondi des montants (3 pour le dinar tunisien).
    currencyDecimals: { type: Number, required: true, min: 0, max: 6 },
    openingHours: {
      type: [{ _id: false, day: Number, closed: Boolean, open: String, close: String }],
      default: [],
    },
    serviceModes: {
      type: { _id: false, onSite: Boolean, takeaway: Boolean, delivery: Boolean },
      default: () => ({ onSite: true, takeaway: true, delivery: false }),
    },
    // Montant decimal en CHAINE (jamais float) : RG-03, comme dans l'API.
    deliveryFee: { type: String, required: true },
    // CMD-04 : delai avant expiration d'une commande en attente de confirmation.
    pendingOrderTimeoutMinutes: { type: Number, required: true },
  },
  { timestamps: { updatedAt: true, createdAt: false }, collection: 'restaurant_settings', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
// La virtual "organizationId" = _id, exposee pour ne pas changer le contrat de l'API.
RestaurantSettingsSchema.virtual('organizationId').get(function (this: { _id: string }) {
  return this._id;
});

export type RestaurantSettings = {
  _id: string;
  timezone: string;
  currency: string;
  currencyDecimals: number;
  openingHours: OpeningHoursDay[];
  serviceModes: ServiceModes;
  deliveryFee: string;
  pendingOrderTimeoutMinutes: number;
  updatedAt: Date;
  organizationId?: string;
};
export const RestaurantSettingsModel: Model<RestaurantSettings> =
  (models.RestaurantSettings as Model<RestaurantSettings>) ||
  model<RestaurantSettings>('RestaurantSettings', RestaurantSettingsSchema);
