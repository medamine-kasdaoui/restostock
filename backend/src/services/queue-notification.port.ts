/** Port de notification de la file ; l'adaptateur réel pourra être choisi plus tard. */
export interface QueueReadyNotification {
  organizationId: string;
  queueEntryId: string;
  dailyNumber: number;
  phone: string | null;
}

export interface QueueNotificationPort {
  sendTableReady(input: QueueReadyNotification): Promise<void>;
}
