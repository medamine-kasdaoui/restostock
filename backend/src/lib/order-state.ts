/**
 * Cycle de vie d'une commande (cahier des charges, chapitre 8). Chaque transition
 * precise l'etat de depart, l'etat d'arrivee, les canaux concernes et la permission.
 * Port fidele de backend/src/orders/order-state.ts (backend equipe).
 */
import { AppError } from './errors';
import { Permission } from './permissions';
import { OrderChannel, OrderStatus } from './order.enums';

export const ORDER_ACTIONS = [
  'accept',
  'reject',
  'expire',
  'start',
  'ready',
  'cancel',
  'handover',
  'dispatch',
  'deliver',
] as const;
export type OrderAction = (typeof ORDER_ACTIONS)[number];

export interface TransitionRule {
  action: OrderAction;
  from: OrderStatus;
  to: OrderStatus;
  channels?: readonly OrderChannel[];
  permission: Permission | null;
  requiresReason: boolean;
}

const NOT_DELIVERY: readonly OrderChannel[] = [OrderChannel.TABLE, OrderChannel.COUNTER, OrderChannel.PICKUP];
const DELIVERY_ONLY: readonly OrderChannel[] = [OrderChannel.DELIVERY];

export const TRANSITIONS: readonly TransitionRule[] = [
  { action: 'accept', from: OrderStatus.PENDING, to: OrderStatus.ACCEPTED, permission: Permission.ORDERS_TAKE, requiresReason: false },
  { action: 'reject', from: OrderStatus.PENDING, to: OrderStatus.REJECTED, permission: Permission.ORDERS_TAKE, requiresReason: true },
  { action: 'expire', from: OrderStatus.PENDING, to: OrderStatus.EXPIRED, permission: null, requiresReason: false },
  { action: 'start', from: OrderStatus.ACCEPTED, to: OrderStatus.IN_PREPARATION, permission: Permission.ORDERS_KITCHEN, requiresReason: false },
  { action: 'ready', from: OrderStatus.IN_PREPARATION, to: OrderStatus.READY, permission: Permission.ORDERS_KITCHEN, requiresReason: false },
  { action: 'cancel', from: OrderStatus.ACCEPTED, to: OrderStatus.CANCELLED_BEFORE_PREPARATION, permission: Permission.ORDERS_CANCEL, requiresReason: true },
  { action: 'cancel', from: OrderStatus.IN_PREPARATION, to: OrderStatus.CANCELLED_AFTER_PREPARATION, permission: Permission.ORDERS_CANCEL, requiresReason: true },
  { action: 'handover', from: OrderStatus.READY, to: OrderStatus.COMPLETED, channels: NOT_DELIVERY, permission: Permission.PICKUP_CONFIRM, requiresReason: false },
  { action: 'dispatch', from: OrderStatus.READY, to: OrderStatus.OUT_FOR_DELIVERY, channels: DELIVERY_ONLY, permission: Permission.DELIVERY_HANDLE, requiresReason: false },
  { action: 'deliver', from: OrderStatus.OUT_FOR_DELIVERY, to: OrderStatus.COMPLETED, channels: DELIVERY_ONLY, permission: Permission.DELIVERY_HANDLE, requiresReason: false },
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  [OrderStatus.PENDING]: 'En attente de confirmation',
  [OrderStatus.ACCEPTED]: 'Acceptée',
  [OrderStatus.REJECTED]: 'Refusée',
  [OrderStatus.EXPIRED]: 'Expirée',
  [OrderStatus.IN_PREPARATION]: 'En préparation',
  [OrderStatus.READY]: 'Prête',
  [OrderStatus.OUT_FOR_DELIVERY]: 'En livraison',
  [OrderStatus.COMPLETED]: 'Terminée',
  [OrderStatus.CLOSED_STALE]: 'Clôturée en fin de journée',
  [OrderStatus.PAYMENT_RECONCILIATION]: 'Paiement à régulariser',
  [OrderStatus.CANCELLED_BEFORE_PREPARATION]: 'Annulée avant préparation',
  [OrderStatus.CANCELLED_AFTER_PREPARATION]: 'Annulée après préparation',
};

export function findTransition(from: OrderStatus, action: OrderAction, channel: OrderChannel) {
  return TRANSITIONS.find((t) => t.from === from && t.action === action && (!t.channels || t.channels.includes(channel)));
}

/** Transition autorisee, ou 409 avec un message comprehensible. */
export function resolveTransition(from: OrderStatus, action: OrderAction, channel: OrderChannel): TransitionRule {
  const rule = findTransition(from, action, channel);
  if (!rule) {
    throw new AppError(
      409,
      'ORDER_STATE_INVALID',
      `Cette action n'est pas possible pour une commande « ${ORDER_STATUS_LABELS[from]} ».`,
    );
  }
  return rule;
}

export function availableActions(from: OrderStatus, channel: OrderChannel): OrderAction[] {
  return TRANSITIONS.filter((t) => t.from === from && (!t.channels || t.channels.includes(channel))).map((t) => t.action);
}

export function isFinal(status: OrderStatus): boolean {
  return !TRANSITIONS.some((t) => t.from === status);
}
