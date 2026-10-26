import type { StockPort } from './stock.port';

/** Adaptateur temporaire. Il confirme la réception métier sans modifier le stock réel. */
export const simulatedPurchaseStock: StockPort = {
  async recordPurchaseReceipt(_restaurantOrganizationId, receipt) {
    return { mode: 'SIMULATED', acceptedItems: receipt.items.length };
  },
};
