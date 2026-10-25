import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

export enum ScanDocumentType {
  /** Facture fournisseur. */
  INVOICE = 'INVOICE',
  /** Bon de livraison. */
  DELIVERY_NOTE = 'DELIVERY_NOTE',
}

export enum ScanStatus {
  /** Brouillon : les lignes extraites attendent une confirmation humaine. */
  PENDING = 'PENDING',
  /** Confirme : les lots et mouvements d'entree ont ete crees. */
  CONFIRMED = 'CONFIRMED',
  /** Rejete : l'utilisateur a choisi la saisie manuelle. */
  REJECTED = 'REJECTED',
  /** L'OCR a echoue ; saisie manuelle proposee. */
  FAILED = 'FAILED',
}

export interface ScanExtractedLine {
  /** Texte brut reconnu sur la ligne. */
  raw: string;
  /** Nom propose pour l'ingredient (null si non reconnu). */
  name: string | null;
  /** Quantite numerique proposee (null si non reconnue). */
  quantity: number | null;
  /** Unite reconnue telle quelle ("kg", "L", "piece"...). */
  unit: string | null;
  /** Prix de la ligne si present. */
  price: number | null;
}

/**
 * Document photographie (facture, bon de livraison) et resultat OCR/IA.
 * `extractedData` est un BROUILLON REVISABLE : le backend ne cree un lot et un
 * mouvement d'entree qu'apres confirmation explicite (Etape 7). Les champs
 * `documentUrl` ne contiennent qu'un identifiant/chemin, jamais un secret.
 * Port fidele de backend/src/stock/ai-scan.schema.ts.
 */
export const AIScanSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    // Toute table metier porte un organizationId indexe (INTEGRATION.md §3).
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    // Identifiant du fichier stocke par le relai Next.js (chemin serveur, pas d'URL signee).
    documentUrl: { type: String, required: true, maxlength: 255 },
    documentType: { type: String, enum: ScanDocumentType, required: true },
    status: { type: String, enum: ScanStatus, default: ScanStatus.PENDING, index: true },
    // Brouillon : lignes + totaux reconnus ; relus et corriges avant confirmation.
    extractedData: {
      type: new Schema(
        {
          lines: { type: [Schema.Types.Mixed], default: [] },
          supplierName: { type: String, default: null },
          total: { type: Number, default: null },
        },
        { _id: false },
      ),
      default: null,
    },
    // Message d'echec OCR quand status = FAILED.
    errorMessage: { type: String, default: null, maxlength: 255 },
    // Taux de confiance global renvoye par le service IA (0 a 1), en chaine decimale.
    confidence: { type: String, default: null },
    createdBy: { type: String, required: true, maxlength: 36, index: true },
    confirmedBy: { type: String, default: null, maxlength: 36 },
    confirmedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'ai_scans', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
// Idempotence du televersement : un seul scan par fichier dans un restaurant.
AIScanSchema.index({ organizationId: 1, documentUrl: 1 }, { unique: true, name: 'uq_scan_org_document' });
AIScanSchema.index({ organizationId: 1, status: 1 }, { name: 'idx_scan_org_status' });

export type AIScan = InferSchemaType<typeof AIScanSchema>;
export const AIScanModel: Model<AIScan> = (models.AIScan as Model<AIScan>) || model<AIScan>('AIScan', AIScanSchema);
