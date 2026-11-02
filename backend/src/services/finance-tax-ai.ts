import type { OrganizationAuthContext } from '../lib/auth-context';
import { askNvidiaNim, NvidiaNimError } from '../lib/nvidia-nim';
import { loadEnv } from '../lib/env';
import { financeSettings } from './finance';
import { taxReport } from './taxes';

/** L'IA commente l'estimation de TVA calculee par taxReport ; elle ne la recalcule pas. */
export async function explainTaxReport(auth: OrganizationAuthContext, days = 30): Promise<{ answer: string; mode: 'ai' | 'deterministic'; model?: string; errorCode?: string }> {
  const [report, settings] = await Promise.all([taxReport(auth, days), financeSettings(auth)]);
  const units = (v: number) => v / 10 ** settings.decimals;
  const fmt = (v: number) => new Intl.NumberFormat('fr-TN', { style: 'currency', currency: report.currency, minimumFractionDigits: settings.decimals }).format(units(v));
  const e = report.estimate;
  const context = {
    period: `${days} derniers jours`,
    currency: report.currency,
    configuredRates: { ventes: report.settings.salesRate, achats: report.settings.purchaseRate, depenses: report.settings.expenseRate, retenue: report.settings.withholdingRate },
    taxIdProvided: Boolean(report.settings.taxId),
    amountsTTC: { ventesCloturees: units(e.salesGross), commandesNonCloturees: units(e.pendingSalesGross), achats: units(e.purchasesGross), depenses: units(e.expensesGross) },
    estimate: { tvaCollectee: units(e.outputVat), tvaDeductible: units(e.inputVat), tvaAPayer: units(e.vatDue), creditDeTva: units(e.credit), retenue: units(e.withholding) },
    method: 'TVA extraite des montants TTC : montant × taux / (100 + taux). Taux saisis par l’utilisateur.',
  };
  try {
    const answer = await askNvidiaNim([
      { role: 'system', content: 'Tu es l’assistant fiscal de RestoStock pour un restaurant ou un fournisseur en Tunisie. On te donne une estimation de TVA déjà calculée par le logiciel à partir de taux configurés par l’utilisateur : ne recalcule rien, n’invente aucun chiffre et n’affirme aucun taux légal ni aucune échéance précise comme une certitude. Réponds en français, en texte simple sans markdown, en deux parties : un paragraphe de 3 phrases maximum qui explique la position de TVA (à payer ou crédit) et ce qui la compose, puis exactement trois actions concrètes pour préparer la déclaration, chacune sur une ligne commençant par « → ». Si les montants sont nuls, explique quelles données manquent. Rappelle que l’estimation doit être validée par un comptable.' },
      { role: 'user', content: `Estimation de TVA (montants en ${report.currency}) : ${JSON.stringify(context)}` },
    ]);
    return { answer, mode: 'ai', model: loadEnv().nvidia.model };
  } catch (error) {
    if (!(error instanceof NvidiaNimError)) throw error;
    const empty = e.salesGross === 0 && e.purchasesGross === 0 && e.expensesGross === 0;
    const answer = empty
      ? ['Aucune vente clôturée, aucun achat ni aucune dépense sur la période : l’estimation de TVA est nulle.', '→ Clôturez les commandes remises pour qu’elles entrent dans les ventes.', '→ Enregistrez les factures fournisseurs et les dépenses avec leur montant TTC.', '→ Vérifiez les taux configurés avec votre comptable.']
      : [
        `Sur les ${days} derniers jours, la TVA collectée est estimée à ${fmt(e.outputVat)} et la TVA déductible à ${fmt(e.inputVat)}. ${e.vatDue > 0 ? `Il resterait environ ${fmt(e.vatDue)} à payer.` : `Vous disposeriez d’un crédit de TVA d’environ ${fmt(e.credit)}.`}`,
        '→ Rassemblez les factures d’achat qui justifient la TVA déductible.',
        e.pendingSalesGross > 0 ? `→ Clôturez les commandes en attente (${fmt(e.pendingSalesGross)}) avant de préparer la déclaration.` : '→ Vérifiez que toutes les ventes de la période sont bien clôturées.',
        '→ Faites valider ces montants par votre comptable avant toute déclaration.',
      ];
    return { answer: answer.join('\n'), mode: 'deterministic', errorCode: error.message };
  }
}
