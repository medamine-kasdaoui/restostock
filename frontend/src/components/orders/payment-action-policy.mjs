const STAFF_PAYABLE_STATUSES = new Set([
  "ACCEPTED",
  "IN_PREPARATION",
  "READY",
  "PAYMENT_RECONCILIATION",
]);

export function mayCollectPayment({ canRecordPayment, isCourier, status, paymentStatus }) {
  if (paymentStatus === "PAID") return false;
  if (isCourier) return status === "OUT_FOR_DELIVERY";
  return canRecordPayment && STAFF_PAYABLE_STATUSES.has(status);
}

export function mayCorrectPayment({ canCorrectPayment, hasUncorrectedPayment }) {
  return canCorrectPayment && hasUncorrectedPayment;
}

export function quoteCashPayment(cashReceived, remainingAmount) {
  const received = Number(cashReceived);
  const remaining = Number(remainingAmount);
  if (!Number.isFinite(received) || !Number.isFinite(remaining) || remaining <= 0 || received + 0.0001 < remaining) {
    return { sufficient: false, changeReturned: 0 };
  }
  return { sufficient: true, changeReturned: Math.round((received - remaining) * 1000) / 1000 };
}
