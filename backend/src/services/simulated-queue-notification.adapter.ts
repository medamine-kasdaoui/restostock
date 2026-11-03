import { QueueNotificationLogModel } from '../models/queue';
import type { QueueNotificationPort, QueueReadyNotification } from './queue-notification.port';

/** Adaptateur de démo : l'état CALLED apparaît au prochain polling du lien de suivi. */
export class SimulatedQueueNotificationAdapter implements QueueNotificationPort {
  async sendTableReady(input: QueueReadyNotification): Promise<void> {
    // Le téléphone sert seulement au futur port réel ; il n'est jamais journalisé ici.
    await QueueNotificationLogModel.create({
      organizationId: input.organizationId,
      queueEntryId: input.queueEntryId,
      dailyNumber: input.dailyNumber,
      channel: 'SIMULATED',
      event: 'TABLE_READY',
      sentAt: new Date(),
    });
  }
}
