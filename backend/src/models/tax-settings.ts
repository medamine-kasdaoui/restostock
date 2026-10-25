import { Schema, model, models, type Model } from 'mongoose';

const schema = new Schema({
  _id: { type: String, required: true },
  salesRate: { type: Number, min: 0, max: 100, default: 19 },
  purchaseRate: { type: Number, min: 0, max: 100, default: 19 },
  expenseRate: { type: Number, min: 0, max: 100, default: 0 },
  withholdingRate: { type: Number, min: 0, max: 100, default: 0 },
  taxId: { type: String, maxlength: 80, default: '' },
  fiscalYearStartMonth: { type: Number, min: 1, max: 12, default: 1 },
  updatedBy: { type: String, required: true },
}, { timestamps: true, collection: 'tax_settings' });

export type TaxSettings = {
  _id: string;
  salesRate: number;
  purchaseRate: number;
  expenseRate: number;
  withholdingRate: number;
  taxId: string;
  fiscalYearStartMonth: number;
  updatedBy: string;
};
export const TaxSettingsModel: Model<TaxSettings> =
  (models.TaxSettings as Model<TaxSettings>) || model<TaxSettings>('TaxSettings', schema);
