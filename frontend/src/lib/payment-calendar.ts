/** Reponse de GET /api/finance/calendar (montants en unites mineures, dates YYYY-MM-DD). */
export type PaymentStatus = "PAID" | "OVERDUE" | "TODAY" | "SOON" | "UPCOMING";
export type CalendarItem = {
  id: string; reference: string; label: string; party: string; kind: "SUPPLIER" | "EXPENSE";
  amount: number; paid: number; remaining: number; createdDay: string; dueDate: string | null;
  due: string; estimated: boolean; status: PaymentStatus; daysFromToday: number;
};
export type PaymentCalendar = {
  currency: string; decimals: number; timezone: string; today: string; termDays: number; cash: number | null;
  items: CalendarItem[];
  totals: { overdue: number; next7: number; next30: number; unpaid: number; unpaidCount: number; overdueCount: number; estimatedCount: number };
};
