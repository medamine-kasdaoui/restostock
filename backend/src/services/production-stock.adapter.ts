import { inStockTransaction, recordAcceptedPurchaseItems } from './production-stock';
import type { StockPort } from './stock.port';

/** Records accepted supplier receipts in the same inventory and movement ledger used by Production. */
export const productionPurchaseStock: StockPort = {
  async recordPurchaseReceipt(restaurantOrganizationId, receipt, session) {
    const record = (activeSession: NonNullable<typeof session>) => recordAcceptedPurchaseItems({
      organizationId: restaurantOrganizationId,
      receiptId: receipt.receiptId,
      membershipId: receipt.receivedByMembershipId,
      items: receipt.items,
      session: activeSession,
    });
    const result = session ? await record(session) : await inStockTransaction(record);
    return { ...result };
  },
};
