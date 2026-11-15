export type MarketplaceTab = { id: "CATALOG" | "ORDERS" | "PAYMENTS" | "REQUESTS" | "RECEIVE" | "HISTORY"; label: string };
export function marketplaceTabs(isSupplier: boolean): MarketplaceTab[];
export function canAddToPurchaseCart(product: { available?: boolean; supplierOrganizationId?: string; priceTnd?: number } | null | undefined): boolean;
export function remainingPurchaseQuantity(line: { quantity?: number; receivedQuantity?: number; cancelledQuantity?: number } | null | undefined): number;
export function defaultReceiptDraft(line: { quantity?: number; receivedQuantity?: number; cancelledQuantity?: number } | null | undefined): { received: string; accepted: string; discrepancy: string; note: string };
export function purchaseTabForStatus(status: string, isSupplier: boolean): string | null;
