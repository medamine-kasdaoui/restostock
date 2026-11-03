const asArray = (value) => (Array.isArray(value) ? value : []);

/** Normalize optional arrays at the API boundary so partial role-specific views render safely. */
export function normalizeOrderBoardResponse(response) {
  if (!response || typeof response !== "object") {
    throw new TypeError("La réponse des commandes est invalide.");
  }

  return {
    ...response,
    items: asArray(response.items)
      .filter((order) => order && typeof order === "object")
      .map((order) => ({
        ...order,
        lines: asArray(order.lines)
          .filter((line) => line && typeof line === "object")
          .map((line) => ({ ...line, options: asArray(line.options) })),
        availableActions: asArray(order.availableActions),
        payments: asArray(order.payments),
        incidents: asArray(order.incidents),
      })),
    toClose: asArray(response.toClose)
      .filter((order) => order && typeof order === "object")
      .map((order) => ({
        ...order,
        lines: asArray(order.lines).filter((line) => line && typeof line === "object").map((line) => ({ ...line, options: asArray(line.options) })),
        availableActions: asArray(order.availableActions),
        payments: asArray(order.payments),
        incidents: asArray(order.incidents),
      })),
  };
}

export function hasCompletionAction(actions) {
  if (!Array.isArray(actions)) return false;
  return actions.includes("handover") || actions.includes("deliver");
}
