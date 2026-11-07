import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

export const QueueEntryStatus = {
  WAITING: 'waiting',
  CALLED: 'called',
  SEATED: 'seated',
  ABSENT: 'absent',
  REMOVED: 'removed',
} as const;
export type QueueEntryStatus = (typeof QueueEntryStatus)[keyof typeof QueueEntryStatus];

/** Passage sans compte obligatoire : customerId n'est present que si une session CLIENT est active. */
export const QueueEntrySchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36 },
    businessDate: { type: String, required: true, maxlength: 10 },
    dailyNumber: { type: Number, required: true, min: 1 },
    customerName: { type: String, required: true, maxlength: 120 },
    partySize: { type: Number, required: true, min: 1, max: 20 },
    phone: { type: String, default: null, maxlength: 20, select: false },
    customerId: { type: String, default: null, maxlength: 36 },
    status: { type: String, enum: Object.values(QueueEntryStatus), default: QueueEntryStatus.WAITING, required: true },
    tableId: { type: String, default: null, maxlength: 36 },
    trackingTokenHash: { type: String, required: true, select: false },
    calledAt: { type: Date, default: null },
    callExpiresAt: { type: Date, default: null },
    seatedAt: { type: Date, default: null },
    absentAt: { type: Date, default: null },
    removedAt: { type: Date, default: null },
    statusReason: { type: String, default: null, maxlength: 300 },
  },
  { timestamps: true, collection: 'queue_entries' },
);
QueueEntrySchema.index({ organizationId: 1, businessDate: 1, dailyNumber: 1 }, { unique: true, name: 'uq_queue_daily_number' });
QueueEntrySchema.index({ organizationId: 1, businessDate: 1, status: 1, createdAt: 1 }, { name: 'idx_queue_live_order' });
QueueEntrySchema.index({ customerId: 1, createdAt: -1 }, { name: 'idx_queue_customer_history' });
QueueEntrySchema.index({ trackingTokenHash: 1 }, { unique: true, name: 'uq_queue_tracking_hash' });

export type QueueEntry = InferSchemaType<typeof QueueEntrySchema>;
export const QueueEntryModel: Model<QueueEntry> =
  (models.QueueEntry as Model<QueueEntry>) || model<QueueEntry>('QueueEntry', QueueEntrySchema);

/** Compteur distinct des commandes, incrémente par le meme service atomique journalier partage. */
const QueueCounterSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36 },
    businessDate: { type: String, required: true, maxlength: 10 },
    sequence: { type: Number, default: 0, min: 0 },
  },
  { versionKey: false, collection: 'queue_counters' },
);
QueueCounterSchema.index({ organizationId: 1, businessDate: 1 }, { unique: true, name: 'uq_queue_counters_day' });
export type QueueCounter = InferSchemaType<typeof QueueCounterSchema>;
export const QueueCounterModel: Model<QueueCounter> =
  (models.QueueCounter as Model<QueueCounter>) || model<QueueCounter>('QueueCounter', QueueCounterSchema);

export interface QueueSettings {
  _id: string;
  averageOccupancyMinutes: number;
  suspended: boolean;
  suspensionReason: string | null;
  updatedAt: Date;
}
const QueueSettingsSchema = new Schema(
  {
    _id: { type: String, required: true, maxlength: 36 },
    averageOccupancyMinutes: { type: Number, default: 45, required: true, min: 15, max: 240 },
    suspended: { type: Boolean, default: false, required: true },
    suspensionReason: { type: String, default: null, maxlength: 300 },
  },
  { timestamps: { createdAt: false, updatedAt: true }, collection: 'queue_settings' },
);
export const QueueSettingsModel: Model<QueueSettings> =
  (models.QueueSettings as Model<QueueSettings>) || model<QueueSettings>('QueueSettings', QueueSettingsSchema);

/** Journal de notifications simulées : aucun nom ni téléphone n'y est stocké. */
export const QueueNotificationLogSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    queueEntryId: { type: String, required: true, maxlength: 36 },
    dailyNumber: { type: Number, required: true },
    channel: { type: String, enum: ['SIMULATED'], default: 'SIMULATED', required: true },
    event: { type: String, enum: ['TABLE_READY'], default: 'TABLE_READY', required: true },
    sentAt: { type: Date, default: Date.now, required: true },
  },
  { versionKey: false, collection: 'queue_notification_logs' },
);
QueueNotificationLogSchema.index({ organizationId: 1, sentAt: -1 }, { name: 'idx_queue_notification_org_date' });
export type QueueNotificationLog = InferSchemaType<typeof QueueNotificationLogSchema>;
export const QueueNotificationLogModel: Model<QueueNotificationLog> =
  (models.QueueNotificationLog as Model<QueueNotificationLog>) || model<QueueNotificationLog>('QueueNotificationLog', QueueNotificationLogSchema);
