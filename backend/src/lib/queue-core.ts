export const QUEUE_CALL_WINDOW_MS = 5 * 60 * 1000;
export const QUEUE_LIVE_STATUSES = ['waiting', 'called'] as const;
export const QUEUE_WAITING_STATUSES = ['waiting'] as const;

export interface QueueTableCandidate {
  id: string;
  capacity: number;
  state?: 'FREE' | 'OCCUPIED';
  heldByQueueEntryId?: string | null;
  reserved?: boolean;
}

/** Séquence isolée par la clé (restaurant, date), remise à 1 si le jour change. */
export function nextDailySequence(previousDate: string | null, previousSequence: number | null, currentDate: string): number {
  if (previousDate !== currentDate) return 1;
  return Math.max(0, previousSequence ?? 0) + 1;
}

/** Estimation non prédictive : groupes devant × durée moyenne / tables adaptées. */
export function estimateQueueWaitMinutes(groupsAhead: number, averageOccupancyMinutes: number, suitableTableCount: number): number | null {
  if (groupsAhead <= 0) return 0;
  if (suitableTableCount <= 0) return null;
  return Math.ceil((groupsAhead * averageOccupancyMinutes) / suitableTableCount);
}

export function tableCanHostParty(partySize: number, capacity: number): boolean {
  return Number.isInteger(partySize) && partySize >= 1 && partySize <= capacity;
}

export function selectQueueTable(tables: QueueTableCandidate[], partySize: number): QueueTableCandidate | null {
  return tables.find((table) => table.state !== 'OCCUPIED' && !table.heldByQueueEntryId && !table.reserved && tableCanHostParty(partySize, table.capacity)) ?? null;
}

export function calledEntryExpired(status: string, calledAt: Date | null | undefined, now: Date): boolean {
  return status === 'called' && !!calledAt && now.getTime() - calledAt.getTime() >= QUEUE_CALL_WINDOW_MS;
}

/** Etat public dérivé : l'occupation réelle domine une réservation ou une retenue de file. */
export function liveTableState(state: string | undefined, held: boolean, reserved: boolean): 'FREE' | 'OCCUPIED' | 'RESERVED' {
  if (state === 'OCCUPIED') return 'OCCUPIED';
  if (held || reserved) return 'RESERVED';
  return 'FREE';
}
