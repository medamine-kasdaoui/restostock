import type { OrganizationAuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import { AuditAction } from '../lib/audit-actions';
import { buildCalendar, isDay } from '../lib/payment-calendar';
import { FinanceEntryModel } from '../models/finance-entry';
import { recordAudit } from './audit';
import { financeAccess, financeSettings, financeSummary, fullFinance } from './finance';

/** Delai de paiement suppose quand une facture n'a pas d'echeance saisie. */
const DEFAULT_TERM_DAYS = 30;
const BILL_KINDS: ('SUPPLIER' | 'EXPENSE')[] = ['SUPPLIER', 'EXPENSE'];

const localDay = (timezone: string) => {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  return (date: Date) => f.format(date);
};

/** Factures fournisseurs et depenses : non reglees, plus celles des 6 derniers mois (historique). */
export async function supplierPaymentCalendar(auth: OrganizationAuthContext) {
  if (!fullFinance(auth)) throw Errors.forbidden();
  const settings = await financeSettings(auth);
  const day = localDay(settings.timezone);
  const since = new Date(Date.now() - 183 * 86_400_000);
  const entries = await FinanceEntryModel.find({
    organizationId: auth.organizationId,
    kind: { $in: BILL_KINDS },
    currency: settings.currency,
    $or: [{ $expr: { $lt: ['$paid', '$amount'] } }, { createdAt: { $gte: since } }],
  }).sort({ createdAt: -1 }).limit(2000).lean();
  const today = day(new Date());
  const calendar = buildCalendar(entries.map(e => ({
    id: e._id, reference: e.reference, label: e.label, party: e.party, kind: e.kind,
    amount: e.amount, paid: e.paid, createdDay: day(e.createdAt), dueDate: e.dueDate ?? null,
  })), today, DEFAULT_TERM_DAYS);
  const { summary } = await financeSummary(auth, 30);
  return { ...settings, today, termDays: DEFAULT_TERM_DAYS, cash: summary.cash, ...calendar };
}

/** PATCH : fixe ou retire l'echeance d'une facture (null = echeance estimee). */
export async function setDueDate(auth: OrganizationAuthContext, id: string, body: Record<string, unknown>) {
  financeAccess(auth, true);
  const dueDate = body?.dueDate === null || body?.dueDate === '' ? null : body?.dueDate;
  if (dueDate !== null && !isDay(dueDate)) throw new AppError(400, 'VALIDATION_ERROR', 'Échéance invalide.', { dueDate: 'Échéance invalide.' });
  const entry = await FinanceEntryModel.findOne({ _id: id, organizationId: auth.organizationId, kind: { $in: BILL_KINDS } });
  if (!entry) throw Errors.notFound();
  const before = entry.dueDate ?? null;
  entry.dueDate = dueDate as string | null;
  entry.version++;
  await entry.save();
  await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.FINANCE_DUE_DATE_CHANGED, target: { type: 'FINANCE_ENTRY', id: entry._id, label: entry.reference }, details: { from: before, to: dueDate } });
  return { id: entry._id, dueDate: entry.dueDate };
}
