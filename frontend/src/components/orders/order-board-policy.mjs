const commonGroups = [
  { id: "PENDING", label: "À valider", statuses: ["PENDING"] },
  { id: "PREPARATION", label: "Cuisine", statuses: ["ACCEPTED", "IN_PREPARATION"] },
  { id: "READY", label: "Prêtes", statuses: ["READY", "OUT_FOR_DELIVERY"] },
  { id: "HISTORY", label: "Terminées / annulées", statuses: ["COMPLETED", "REJECTED", "EXPIRED", "CANCELLED_BEFORE_PREPARATION", "CANCELLED_AFTER_PREPARATION", "CLOSED_STALE"] },
];

const roleGroups = {
  PATRON: [...commonGroups, { id: "PAYMENTS", label: "Régularisation", statuses: ["PAYMENT_RECONCILIATION"] }, { id: "STALE", label: "À clôturer", statuses: [] }],
  CAISSIER: [
    { id: "PENDING", label: "À valider", statuses: ["PENDING"] },
    { id: "READY", label: "Prêtes", statuses: ["READY"] },
    { id: "PAYMENTS", label: "Encaissement", statuses: ["ACCEPTED", "IN_PREPARATION", "READY", "PAYMENT_RECONCILIATION"] },
    { id: "HISTORY", label: "Terminées du jour", statuses: ["COMPLETED", "REJECTED", "EXPIRED", "CANCELLED_BEFORE_PREPARATION", "CANCELLED_AFTER_PREPARATION", "CLOSED_STALE"] },
    { id: "STALE", label: "À clôturer", statuses: [] },
  ],
  CHEF: [
    { id: "TO_PREPARE", label: "À préparer", statuses: ["ACCEPTED"] },
    { id: "IN_PREPARATION", label: "En préparation", statuses: ["IN_PREPARATION"] },
    { id: "READY", label: "Prêtes", statuses: ["READY"] },
  ],
  LIVREUR: [
    { id: "TO_PICKUP", label: "À récupérer", statuses: ["READY"] },
    { id: "IN_DELIVERY", label: "En cours", statuses: ["OUT_FOR_DELIVERY"] },
    { id: "HISTORY", label: "Terminées", statuses: ["COMPLETED"] },
  ],
};

const assignableDeliveryStatuses = new Set(["ACCEPTED", "IN_PREPARATION", "READY"]);
const channelLabels = { TABLE: "Sur place", COUNTER: "Comptoir", PICKUP: "À emporter", DELIVERY: "Livraison" };

export function canAssignDelivery(status) {
  return assignableDeliveryStatuses.has(status);
}

export function channelDisplayLabel(channel, tableLabel) {
  const label = channelLabels[channel] ?? channel;
  return channel === "TABLE" && tableLabel ? `${label} · Table ${tableLabel}` : label;
}

export function orderActionLabel(action, role) {
  if (role === "LIVREUR" && action === "dispatch") return "Démarrer";
  if (role === "LIVREUR" && action === "deliver") return "Livrée";
  return ({ dispatch: "Récupérée", deliver: "Confirmer la livraison" })[action] ?? action;
}

export function orderTabsForRole(role) {
  return roleGroups[role] ?? commonGroups;
}

export function orderBelongsToTab(order, group, role) {
  if (group.id === "STALE") return false;
  if (role === "CAISSIER") {
    if (group.id === "READY") return order.status === "READY" && order.paymentStatus === "PAID";
    if (group.id === "PAYMENTS") {
      return ["ACCEPTED", "IN_PREPARATION"].includes(order.status)
        || (order.status === "READY" && order.paymentStatus !== "PAID")
        || order.status === "PAYMENT_RECONCILIATION";
    }
  }
  return group.statuses.includes(order.status);
}

export function formatOrderReference(dailyNumber, businessDate) {
  const date = typeof businessDate === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(businessDate) : null;
  return `n° ${dailyNumber}${date ? ` · ${date[3]}/${date[2]}` : ""}`;
}

export function rejectionTrackingMessage(status, reason) {
  return status === "REJECTED" && reason ? `Commande refusée — ${reason}` : null;
}

export function closureTrackingReason(closureReason, events = []) {
  if (closureReason) return closureReason;
  return [...events].reverse().find(event => event?.toStatus === "CLOSED_STALE" && event.reason)?.reason ?? null;
}

export function normalizeRequiredReason(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function isClosureReasonIncomplete(value) {
  const length = Array.from(normalizeRequiredReason(value)).length;
  return length < 10 || length > 500;
}

export function roleCanSeeFinance(role) {
  return role !== "CHEF";
}

export function roleCanSeeDeliveryDetails(role) {
  return role === "PATRON" || role === "LIVREUR";
}

export function isOrderLate(order, now = Date.now()) {
  if (!["ACCEPTED", "IN_PREPARATION"].includes(order.status)) return false;
  const startedAt = Date.parse(order.createdAt);
  return Number.isFinite(startedAt) && now > startedAt + Math.max(1, order.estimatedPreparationMinutes) * 60_000;
}
