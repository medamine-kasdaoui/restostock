import type { OrganizationAuthContext } from '../lib/auth-context';
import { Errors } from '../lib/errors';
import { computeHealth, exampleHealthInput } from '../lib/finance-health';
import { askNvidiaNim, NvidiaNimError } from '../lib/nvidia-nim';
import { loadEnv } from '../lib/env';
import { financeSettings, financeSummary, fullFinance } from './finance';

/** Score et anomalies calcules par regles a partir des 90 derniers jours (ou d'un jeu fictif). */
export async function financeHealth(auth: OrganizationAuthContext, example = false) {
  if (!fullFinance(auth)) throw Errors.forbidden();
  if (example) {
    const settings = await financeSettings(auth);
    const now = new Date().toISOString();
    return { ...computeHealth(exampleHealthInput(now, settings.decimals)), example: true, generatedAt: now, ...settings, organizationName: 'Restaurant fictif' };
  }
  const data = await financeSummary(auth, 90);
  const s = data.summary;
  const result = computeHealth({
    now: data.to,
    cash: s.cash ?? 0,
    receivable: s.receivable,
    payable: s.payable ?? 0,
    sales: s.sales ?? 0,
    losses: s.losses ?? 0,
    missingLossCosts: s.missingLossCosts,
    refundable: s.refundable,
    flows: data.flows,
    records: data.records,
  });
  return { ...result, example: false, generatedAt: data.to, currency: data.currency, decimals: data.decimals, timezone: data.timezone, organizationName: data.organizationName };
}

/** Explication en langage naturel. L'IA commente le bilan, elle ne le calcule pas. */
export async function explainFinanceHealth(auth: OrganizationAuthContext, example = false): Promise<{ answer: string; mode: 'ai' | 'deterministic'; model?: string; errorCode?: string }> {
  const health = await financeHealth(auth, example);
  const units = (v: number) => v / 10 ** health.decimals;
  const context = {
    score: health.score,
    grade: health.grade,
    currency: health.currency,
    factors: health.factors.map(f => ({ label: f.label, weight: f.weight, score: f.score, value: f.value })),
    anomalies: health.anomalies.slice(0, 8).map(a => ({ severity: a.severity, title: a.title, detail: a.detail, amount: units(a.amount), reference: a.reference })),
  };
  try {
    const answer = await askNvidiaNim([
      { role: 'system', content: 'Tu es le conseiller financier de RestoStock pour un restaurant ou un fournisseur en Tunisie. On te donne un bilan de santé déjà calculé par des règles : ne recalcule pas le score et n’invente aucun chiffre. Réponds en français, en texte simple sans markdown, en deux parties : un paragraphe de 3 phrases maximum qui explique la note et ce qui la tire vers le bas, puis exactement trois actions concrètes pour cette semaine, chacune sur une ligne commençant par « → ». Une anomalie est un point à vérifier, jamais une accusation. Tu ne remplaces pas un comptable.' },
      { role: 'user', content: `Bilan de santé financière (montants en ${health.currency}) : ${JSON.stringify(context)}` },
    ]);
    return { answer, mode: 'ai', model: loadEnv().nvidia.model };
  } catch (error) {
    if (!(error instanceof NvidiaNimError)) throw error;
    const weakest = health.factors.filter(f => f.score !== null).sort((a, b) => a.score! - b.score!).slice(0, 3);
    const intro = health.score === null
      ? 'Les données sont encore insuffisantes pour une note globale.'
      : `La note de ${health.score}/100 dépend surtout de : ${weakest.map(f => f.label.toLowerCase()).join(', ')}.`;
    return { answer: [intro, ...weakest.map(f => `→ ${f.advice}`)].join('\n'), mode: 'deterministic', errorCode: error.message };
  }
}
