export function formatTnd(amount) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return "—";
  const formatted = new Intl.NumberFormat("fr-TN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(value);
  return `${formatted} DT`;
}
