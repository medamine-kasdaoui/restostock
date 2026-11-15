export function marketplaceTabs(isSupplier) {
  return isSupplier
    ? [
        { id: "CATALOG", label: "Catalogue" },
        { id: "ORDERS", label: "Commandes reçues" },
        { id: "PAYMENTS", label: "Paiements" },
      ]
    : [
        { id: "CATALOG", label: "Catalogue" },
        { id: "REQUESTS", label: "Demandes" },
        { id: "RECEIVE", label: "À réceptionner" },
        { id: "HISTORY", label: "Historique" },
      ];
}

export function canAddToPurchaseCart(product) {
  return Boolean(product?.available && product?.supplierOrganizationId && Number(product?.priceTnd) > 0);
}

export function remainingPurchaseQuantity(line) {
  return Math.max(0, Number(line?.quantity ?? 0) - Number(line?.receivedQuantity ?? 0) - Number(line?.cancelledQuantity ?? 0));
}

export function defaultReceiptDraft(line) {
  const remaining = remainingPurchaseQuantity(line);
  return { received: String(remaining), accepted: String(remaining), discrepancy: "NONE", note: "" };
}

export function purchaseTabForStatus(status, isSupplier) {
  if (isSupplier) return status === "PENDING_APPROVAL" || status === "CANCELLED" ? null : "ORDERS";
  if (["SHIPPED", "PARTIALLY_RECEIVED"].includes(status)) return "RECEIVE";
  if (["RECEIVED", "REJECTED", "CANCELLED", "CLOSED"].includes(status)) return "HISTORY";
  return "REQUESTS";
}
