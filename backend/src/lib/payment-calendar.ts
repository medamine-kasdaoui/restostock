/**
 * Calendrier des paiements fournisseurs : echeance de chaque facture et statut.
 * Fonctions pures (testees sans base). Dates au format YYYY-MM-DD dans le fuseau
 * du restaurant ; montants en unites mineures.
 */
export type CalendarEntry = { id: string; reference: string; label: string; party: string; kind: string; amount: number; paid: number; createdDay: string; dueDate: string | null };
export type PaymentStatus = 'PAID' | 'OVERDUE' | 'TODAY' | 'SOON' | 'UPCOMING';
export type CalendarItem = CalendarEntry & { due: string; estimated: boolean; remaining: number; status: PaymentStatus; daysFromToday: number };

const DAY = 86_400_000;
const dayNumber = (day: string) => Date.parse(day + 'T00:00:00Z') / DAY;
export const addDays = (day: string, days: number) => new Date((dayNumber(day) + days) * DAY).toISOString().slice(0, 10);

/** Valide une date YYYY-MM-DD reelle (refuse 2026-02-30). */
export function isDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
}

export function buildCalendar(entries: CalendarEntry[], today: string, termDays = 30) {
  const items: CalendarItem[] = entries.map(e => {
    const estimated = !e.dueDate;
    const due = e.dueDate ?? addDays(e.createdDay, termDays);
    const remaining = Math.max(0, e.amount - e.paid);
    const daysFromToday = dayNumber(due) - dayNumber(today);
    const status: PaymentStatus = remaining === 0 ? 'PAID' : daysFromToday < 0 ? 'OVERDUE' : daysFromToday === 0 ? 'TODAY' : daysFromToday <= 7 ? 'SOON' : 'UPCOMING';
    return { ...e, due, estimated, remaining, status, daysFromToday };
  }).sort((a, b) => a.due.localeCompare(b.due) || b.remaining - a.remaining);

  const unpaid = items.filter(i => i.remaining > 0);
  const sum = (list: CalendarItem[]) => list.reduce((n, i) => n + i.remaining, 0);
  return {
    items,
    totals: {
      overdue: sum(unpaid.filter(i => i.status === 'OVERDUE')),
      next7: sum(unpaid.filter(i => i.daysFromToday >= 0 && i.daysFromToday <= 7)),
      next30: sum(unpaid.filter(i => i.daysFromToday >= 0 && i.daysFromToday <= 30)),
      unpaid: sum(unpaid),
      unpaidCount: unpaid.length,
      overdueCount: unpaid.filter(i => i.status === 'OVERDUE').length,
      estimatedCount: unpaid.filter(i => i.estimated).length,
    },
  };
}
