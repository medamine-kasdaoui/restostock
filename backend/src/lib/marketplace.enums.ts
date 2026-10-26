export enum PurchaseStatus {
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  SENT_TO_SUPPLIER = 'SENT_TO_SUPPLIER',
  ACCEPTED = 'ACCEPTED',
  PREPARING = 'PREPARING',
  SHIPPED = 'SHIPPED',
  PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED',
  RECEIVED = 'RECEIVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  CLOSED = 'CLOSED',
}

export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  [PurchaseStatus.PENDING_APPROVAL]: 'À valider',
  [PurchaseStatus.SENT_TO_SUPPLIER]: 'Envoyée au fournisseur',
  [PurchaseStatus.ACCEPTED]: 'Acceptée',
  [PurchaseStatus.PREPARING]: 'En préparation',
  [PurchaseStatus.SHIPPED]: 'Expédiée',
  [PurchaseStatus.PARTIALLY_RECEIVED]: 'Réception partielle',
  [PurchaseStatus.RECEIVED]: 'Réceptionnée',
  [PurchaseStatus.REJECTED]: 'Refusée',
  [PurchaseStatus.CANCELLED]: 'Annulée',
  [PurchaseStatus.CLOSED]: 'Clôturée',
};

export type PurchasePaymentMethod = 'CASH' | 'TRANSFER' | 'CHEQUE' | 'OTHER';
export type ReceiptDiscrepancy = 'NONE' | 'MISSING' | 'DAMAGED' | 'NON_CONFORMING';
