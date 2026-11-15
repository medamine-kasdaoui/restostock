import { createElement as h, Fragment } from "react";

const rejectionOptions = [
  ["STOCK_OUT", "Rupture de stock"],
  ["CLOSED", "Fermeture"],
  ["OTHER", "Autre"],
];

export function normalizeRejectionText(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

export function isRejectionFormIncomplete(reasonCode, reasonText) {
  if (!rejectionOptions.some(([code]) => code === reasonCode)) return true;
  if (reasonCode !== "OTHER") return false;
  const length = Array.from(normalizeRejectionText(reasonText)).length;
  return length < 10 || length > 492;
}

export function OrderRejectionDialog({
  orderReference,
  reasonCode,
  reasonText,
  onReasonCodeChange,
  onReasonTextChange,
  onCancel,
  onSubmit,
  error = "",
  busy = false,
}) {
  const incomplete = isRejectionFormIncomplete(reasonCode, reasonText);

  return h("div", {
    className: "fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4",
    role: "presentation",
    onMouseDown: event => {
      if (event.target === event.currentTarget && !busy) onCancel();
    },
  }, h("form", {
    role: "dialog",
    "aria-modal": "true",
    "aria-labelledby": "order-reject-title",
    onSubmit,
    className: "w-full max-w-md rounded-2xl bg-white p-5 shadow-xl",
  },
  h("h2", { id: "order-reject-title", className: "text-lg font-bold" }, `Refuser la commande · ${orderReference}`),
  h("label", { htmlFor: "reject-reason-code", className: "mt-4 block text-sm font-semibold" }, "Motif du refus"),
  h("select", {
    id: "reject-reason-code",
    required: true,
    value: reasonCode,
    onChange: event => onReasonCodeChange(event.target.value),
    className: "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2",
  },
  h("option", { value: "", disabled: true }, "Choisir un motif"),
  ...rejectionOptions.map(([code, label]) => h("option", { key: code, value: code }, label))),
  reasonCode === "OTHER" && h(Fragment, null,
    h("label", { htmlFor: "reject-reason-text", className: "mt-4 block text-sm font-semibold" }, "Précisez le motif (10 caractères minimum)"),
    h("textarea", {
      id: "reject-reason-text",
      required: true,
      minLength: 10,
      maxLength: 492,
      value: reasonText,
      onChange: event => onReasonTextChange(event.target.value),
      className: "mt-1 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2",
    }),
    h("p", { className: "mt-1 text-xs text-slate-500" }, "Le motif sera affiché au client sur le suivi de commande."),
  ),
  error && h("p", { role: "alert", className: "mt-3 text-sm text-red-700" }, error),
  h("div", { className: "mt-5 flex justify-end gap-2" },
    h("button", { type: "button", disabled: busy, onClick: onCancel, className: "rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold" }, "Annuler"),
    h("button", {
      type: "submit",
      disabled: busy || incomplete,
      className: "rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50",
    }, busy ? "Enregistrement…" : "Confirmer"),
  )));
}
