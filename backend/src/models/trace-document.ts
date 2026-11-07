import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Contenu d'un document de lot (certificat, analyse, bon de livraison, PV de reception).
 * Collection separee du lot : un lot reste leger meme avec plusieurs fichiers.
 */
const schema = new Schema({
  _id: { type: String, required: true },
  lotId: { type: String, required: true, index: true },
  organizationId: { type: String, required: true },
  content: { type: Buffer, required: true },
  uploadedBy: { type: String, required: true },
}, { timestamps: true, collection: 'trace_documents' });

export type TraceDocument = InferSchemaType<typeof schema>;
export const TraceDocumentModel: Model<TraceDocument> = (models.TraceDocument as Model<TraceDocument>) || model('TraceDocument', schema);
