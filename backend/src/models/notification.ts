import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Notification interne du module Notifications (toute la plateforme).
 * Un envoi = une ligne ADRESSEE a un destinataire (userId) : les notifications
 * d'equipe sont DUPLIQUEES pour chaque membre actif de l'organisation (cote
 * service), ce qui garde la lecture tres simple (filtre userId) et l'isolation
 * entre comptes naturelle.
 *
 * Les hooks metier (commande, reservation, paiement, stock, inscription)
 * creent ces lignes en « best effort » : le service avale les erreurs pour
 * qu'une notification jamais bloquant un encaissement ou une preparation.
 */
export const NotificationType = {
  /** Nouvelle commande en ligne -> equipe de l'organisation. */
  ORDER_CREATED: 'ORDER_CREATED',
  /** Changement de statut de commande -> client rattache. */
  ORDER_STATUS: 'ORDER_STATUS',
  /** Paiement en ligne confirme -> client rattache. */
  PAYMENT_SUCCEEDED: 'PAYMENT_SUCCEEDED',
  /** Nouvelle reservation -> equipe de l'organisation. */
  RESERVATION_CREATED: 'RESERVATION_CREATED',
  /** Demande de reservation recue -> client. */
  RESERVATION_RECEIVED: 'RESERVATION_RECEIVED',
  /** Alerte de stock ouverte (seuil, peremption) -> equipe. */
  STOCK_ALERT: 'STOCK_ALERT',
  /** Nouvelle demande d'inscription -> administrateurs plateforme. */
  REGISTRATION_RECEIVED: 'REGISTRATION_RECEIVED',
} as const;
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];

export const NotificationSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    // Destinataire : la lecture est toujours filtree par userId (jamais par
    // organizationId seule, qui ouvrirait les notifications d'un autre compte).
    userId: { type: String, required: true, maxlength: 36 },
    // Contexte organisation (null pour les notifications plateforme).
    organizationId: { type: String, default: null, maxlength: 36 },
    type: { type: String, enum: Object.values(NotificationType), required: true },
    // Textes en francais (libelles affiches a l'ecran).
    title: { type: String, required: true, maxlength: 160 },
    body: { type: String, required: true, maxlength: 400 },
    // Lien interne relatif (ex. /client/commandes/:id) — null si aucune page.
    link: { type: String, default: null, maxlength: 300 },
    readAt: { type: Date, default: null },
    createdAt: { type: Date, default: () => new Date() },
  },
  { timestamps: false, collection: 'notifications', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
NotificationSchema.index({ userId: 1, readAt: 1 }, { name: 'idx_notification_user_read' });
NotificationSchema.index({ userId: 1, createdAt: -1 }, { name: 'idx_notification_user_created' });
// Purge automatique apres 90 jours : l'historique des notifications est court
// par nature (le suivi vit dans les pages commandes/reservations).
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60, name: 'idx_notification_ttl' });

export type Notification = InferSchemaType<typeof NotificationSchema>;
export const NotificationModel: Model<Notification> =
  (models.Notification as Model<Notification>) || model<Notification>('Notification', NotificationSchema);
