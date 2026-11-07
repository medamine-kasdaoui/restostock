import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * RestoStock Trace : details d'un lot alimentaire suivi du fournisseur au restaurant.
 * MongoDB garde les details et les documents ; la blockchain (contrat LotTraceability)
 * garde l'identifiant du lot, les adresses, les empreintes et les etapes.
 *
 * DRAFT : enregistre ici mais pas encore sur la blockchain (transaction MetaMask a signer).
 * REGISTERED / SHIPPED / RECEIVED : recopies de l'etat lu sur la blockchain.
 */
export const TraceStatus = { DRAFT: 'DRAFT', REGISTERED: 'REGISTERED', SHIPPED: 'SHIPPED', RECEIVED: 'RECEIVED' } as const;
export type TraceStatus = (typeof TraceStatus)[keyof typeof TraceStatus];
export const TraceStep = { REGISTER: 'REGISTER', SHIP: 'SHIP', RECEIVE: 'RECEIVE' } as const;
export type TraceStep = (typeof TraceStep)[keyof typeof TraceStep];

const DocumentRefSchema = new Schema({
  _id: { type: String, required: true },
  step: { type: String, enum: Object.values(TraceStep), required: true },
  name: { type: String, required: true, maxlength: 160 },
  mimeType: { type: String, required: true, maxlength: 100 },
  size: { type: Number, required: true },
  /** SHA-256 du fichier, 0x + 64 hex : c'est cette empreinte qui est ancree sur la blockchain. */
  sha256: { type: String, required: true },
  /** Vrai quand l'empreinte a ete retrouvee dans le contrat. */
  anchored: { type: Boolean, default: false },
  uploadedAt: { type: Date, required: true },
}, { _id: false });

const TxSchema = new Schema({
  hash: { type: String, required: true },
  blockNumber: { type: Number, required: true },
  at: { type: Date, required: true },
}, { _id: false });

const schema = new Schema({
  _id: { type: String, default: () => randomUUID() },
  /** bytes32 transmis au contrat : keccak256("restostock-trace:" + _id). */
  chainLotId: { type: String, required: true, unique: true },
  lotCode: { type: String, required: true, maxlength: 60 },
  supplierOrganizationId: { type: String, required: true, index: true },
  restaurantOrganizationId: { type: String, required: true, index: true },
  supplierAddress: { type: String, required: true },
  restaurantAddress: { type: String, required: true },
  product: {
    name: { type: String, required: true, maxlength: 120 },
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, required: true, maxlength: 20 },
    origin: { type: String, default: '', maxlength: 120 },
    productionDate: { type: String, default: null },
    expiryDate: { type: String, default: null },
    storage: { type: String, default: '', maxlength: 120 },
  },
  notes: { type: String, default: '', maxlength: 1000 },
  status: { type: String, enum: Object.values(TraceStatus), default: TraceStatus.DRAFT, index: true },
  documents: { type: [DocumentRefSchema], default: [] },
  transactions: {
    register: { type: TxSchema, default: null },
    ship: { type: TxSchema, default: null },
    receive: { type: TxSchema, default: null },
  },
  /** Ecart entre MongoDB et la blockchain (adresse ou empreinte), signale sur la page d'historique. */
  chainMismatch: { type: String, default: null },
  createdBy: { type: String, required: true },
}, { timestamps: true, collection: 'trace_lots' });
schema.index({ supplierOrganizationId: 1, lotCode: 1 }, { unique: true });

export type TraceLot = InferSchemaType<typeof schema>;
export const TraceLotModel: Model<TraceLot> = (models.TraceLot as Model<TraceLot>) || model('TraceLot', schema);
