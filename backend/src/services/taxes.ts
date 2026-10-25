import type { OrganizationAuthContext } from '../lib/auth-context';
import { Permission } from '../lib/permissions';
import { AppError, Errors } from '../lib/errors';
import { TaxSettingsModel } from '../models/tax-settings';
import { financeSummary } from './finance';

function can(auth: OrganizationAuthContext, permission: Permission) {
  if (!auth.permissions.includes(permission)) throw Errors.forbidden();
}

export async function getTaxSettings(auth: OrganizationAuthContext) {
  can(auth, Permission.TAX_READ);
  const current = await TaxSettingsModel.findById(auth.organizationId).lean();
  return current ?? { _id: auth.organizationId, salesRate: 19, purchaseRate: 19, expenseRate: 0, withholdingRate: 0, taxId: '', fiscalYearStartMonth: 1 };
}

export async function updateTaxSettings(auth: OrganizationAuthContext, body: Record<string, unknown>) {
  can(auth, Permission.TAX_MANAGE);
  const values = ['salesRate', 'purchaseRate', 'expenseRate', 'withholdingRate'];
  for (const key of values) {
    if (typeof body[key] !== 'number' || body[key] < 0 || body[key] > 100) {
      throw new AppError(400, 'VALIDATION_ERROR', `Taux invalide : ${key}.`);
    }
  }
  if (typeof body.taxId !== 'string' || body.taxId.length > 80) throw new AppError(400, 'VALIDATION_ERROR', 'Identifiant fiscal invalide.');
  const fiscalYearStartMonth = Number(body.fiscalYearStartMonth);
  if (!Number.isInteger(fiscalYearStartMonth) || fiscalYearStartMonth < 1 || fiscalYearStartMonth > 12) throw new AppError(400, 'VALIDATION_ERROR', 'Mois fiscal invalide.');
  return TaxSettingsModel.findOneAndUpdate(
    { _id: auth.organizationId },
    { ...Object.fromEntries(values.map(key => [key, body[key]])), taxId: body.taxId.trim(), fiscalYearStartMonth, updatedBy: auth.userId },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  ).lean();
}

export async function taxReport(auth: OrganizationAuthContext, days = 30) {
  can(auth, Permission.TAX_READ);
  if (![7, 30, 90].includes(days)) throw new AppError(400, 'VALIDATION_ERROR', 'Période invalide.');
  const [settings, finance] = await Promise.all([getTaxSettings(auth), financeSummary(auth, days)]);
  const rates = settings;
  const salesGross = finance.summary.sales ?? 0;
  const purchasesGross = finance.summary.purchases ?? 0;
  const expensesGross = finance.summary.expenses ?? 0;
  const pendingSalesGross = finance.records
    .filter(record => record.kind === 'CLIENT' && record.status !== 'COMPLETED' && !['REJECTED', 'EXPIRED', 'CANCELLED_BEFORE_PREPARATION', 'CANCELLED_AFTER_PREPARATION'].includes(record.status))
    .reduce((total, record) => total + record.amount, 0);
  const tax = (gross: number, rate: number) => Math.round(gross * rate / (100 + rate));
  const outputVat = tax(salesGross, rates.salesRate);
  const inputVat = tax(purchasesGross, rates.purchaseRate) + tax(expensesGross, rates.expenseRate);
  const withholding = Math.round((salesGross * rates.withholdingRate) / 100);
  return {
    period: { days, from: finance.from, to: finance.to },
    currency: finance.currency,
    settings,
    estimate: { salesGross, purchasesGross, expensesGross, pendingSalesGross, outputVat, inputVat, withholding, vatDue: Math.max(0, outputVat - inputVat), credit: Math.max(0, inputVat - outputVat) },
    dataNote: pendingSalesGross > 0
      ? `${pendingSalesGross} unités minimales de commandes sont encore en préparation ou non clôturées ; elles ne sont pas incluses dans les ventes fiscales estimées.`
      : 'Les ventes fiscales estimées comprennent uniquement les commandes clôturées.',
    disclaimer: 'Estimation à partir de montants TTC et de taux configurables. À valider par votre comptable avant toute déclaration ou paiement.',
  };
}
