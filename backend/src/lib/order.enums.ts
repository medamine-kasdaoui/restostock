/**
 * Codes stables du module Commandes (module 4). Repris du travail de Rayhana
 * (membre 4), tel que present dans le depot backend d'equipe.
 */

export enum OrderChannel {
  TABLE = 'TABLE',
  COUNTER = 'COUNTER',
  PICKUP = 'PICKUP',
  DELIVERY = 'DELIVERY',
}

export enum OrderStatus {
  PENDING = 'PENDING',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED',
  IN_PREPARATION = 'IN_PREPARATION',
  READY = 'READY',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  COMPLETED = 'COMPLETED',
  /** Terminal legacy state kept for records migrated from the previous backend. */
  CLOSED_STALE = 'CLOSED_STALE',
  /** Legacy state requiring an additional cash entry before it can be completed. */
  PAYMENT_RECONCILIATION = 'PAYMENT_RECONCILIATION',
  CANCELLED_BEFORE_PREPARATION = 'CANCELLED_BEFORE_PREPARATION',
  CANCELLED_AFTER_PREPARATION = 'CANCELLED_AFTER_PREPARATION',
}

export enum PaymentStatus {
  DUE = 'DUE',
  PARTIAL = 'PARTIAL',
  PAID = 'PAID',
  REFUND_PENDING = 'REFUND_PENDING',
  REFUNDED = 'REFUNDED',
}

export enum LineStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
  CANCELLED = 'CANCELLED',
}

export enum OptionType {
  EXTRA = 'EXTRA',
  REMOVAL = 'REMOVAL',
}

export enum OrderPaymentMethod {
  CASH = 'CASH',
  /** Regle en ligne via la passerelle (reference dans payment_transactions). */
  ONLINE = 'ONLINE',
  /** Regle en especes a la livraison / au comptoir (encaissement sur place). */
  CASH_ON_DELIVERY = 'CASH_ON_DELIVERY',
}

/**
 * Choix de paiement exprime PAR LE CLIENT a la commande (avant encaissement).
 * ONLINE : redirection vers la passerelle ; CASH_ON_DELIVERY : paye plus tard,
 * la commande reste NON PAYEE jusqu a l encaissement.
 */
export enum PaymentChoice {
  ONLINE = 'ONLINE',
  CASH_ON_DELIVERY = 'CASH_ON_DELIVERY',
}

export enum IncidentType {
  STOCK_OUT = 'STOCK_OUT',
  PREPARATION_ERROR = 'PREPARATION_ERROR',
  CUSTOMER_ABSENT = 'CUSTOMER_ABSENT',
  OTHER = 'OTHER',
}

export enum IncidentStatus {
  OPEN = 'OPEN',
  RESOLVED = 'RESOLVED',
}

export enum DeliveryStatus {
  WAITING = 'WAITING',
  ASSIGNED = 'ASSIGNED',
  PICKED_UP = 'PICKED_UP',
  DELIVERED = 'DELIVERED',
  INCIDENT = 'INCIDENT',
}
