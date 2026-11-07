const COMPLETION_ACTIONS = new Set(["handover", "deliver"]);

export function mayShowCompletionAction(action, paymentStatus) {
  return !COMPLETION_ACTIONS.has(action) || paymentStatus === "PAID";
}
