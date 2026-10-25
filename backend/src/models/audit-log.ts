import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Journal des actions importantes (ACC-04). Volontairement SANS reference :
 * une ligne doit survivre a la suppression de son auteur ou de sa cible, et le
 * nom affiche est fige au moment de l'action. `_id` auto (ObjectId) : le
 * tri chronologique utilise createdAt puis _id, comme l'ancien bigint auto-incrmente.
 * Port fidele de backend/src/audit/audit-log.schema.ts.
 */
export const AuditLogSchema = new Schema(
  {
    actorUserId: { type: String, default: null, maxlength: 36 },
    actorName: { type: String, default: null, maxlength: 170 },
    actorRole: { type: String, default: null, maxlength: 20, index: true },
    // Organisation concernee : c'est elle qui voit la ligne dans son historique.
    organizationId: { type: String, default: null, maxlength: 36, index: true },
    action: { type: String, required: true, maxlength: 60, index: true },
    targetType: { type: String, default: null, maxlength: 40 },
    targetId: { type: String, default: null, maxlength: 36 },
    targetLabel: { type: String, default: null, maxlength: 200 },
    // Modifications utiles (avant/apres). Nettoye des secrets par l'audit.
    details: { type: Schema.Types.Mixed, default: null },
    ip: { type: String, default: null, maxlength: 64 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'audit_logs', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
// Lists d'historique : pagination par date (organisation OU role admin technique).
AuditLogSchema.index({ organizationId: 1, createdAt: -1 }, { name: 'idx_audit_org_date' });
AuditLogSchema.index({ actorRole: 1, createdAt: -1 }, { name: 'idx_audit_role_date' });

export type AuditLog = InferSchemaType<typeof AuditLogSchema>;
export const AuditLogModel: Model<AuditLog> =
  (models.AuditLog as Model<AuditLog>) || model<AuditLog>('AuditLog', AuditLogSchema);
