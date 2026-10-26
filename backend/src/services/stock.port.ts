export type StockReceipt = {
  receiptId: string;
  purchaseRequestId: string;
  supplierOrganizationId: string;
  receivedByMembershipId: string;
  items: Array<{
    productId: string;
    productName: string;
    unit: string;
    quantity: number;
    unitCostTnd: number;
  }>;
};

export type StockReceiptResult = { mode: 'SIMULATED' | 'CONNECTED' | 'PARTIAL'; acceptedItems: number; skippedItems?: number };

/** Contrat réservé au raccordement au module 2. Le module 5 ne modifie jamais le stock directement. */
export interface StockPort {
  recordPurchaseReceipt(restaurantOrganizationId: string, receipt: StockReceipt, session?: import('mongoose').ClientSession): Promise<StockReceiptResult>;
}
