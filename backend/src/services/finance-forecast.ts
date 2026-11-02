import type { OrganizationAuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import { askNvidiaNim, NvidiaNimError } from '../lib/nvidia-nim';
import { loadEnv } from '../lib/env';
import { financeSettings, financeSummary, fullFinance } from './finance';

type Point = { date: string; balance: number; lower?: number; upper?: number };
type Forecast = { cash: number; days: number; activeDays: number; history: Point[]; future: Point[] };

const invalid = () => new AppError(400, 'VALIDATION_ERROR', 'Prévision invalide.');
const int = (v: unknown) => { if (!Number.isSafeInteger(v)) throw invalid(); return v as number; };

/** La prevision est calculee par la page ; on n'accepte que sa forme attendue. */
function parseForecast(body: Record<string, unknown>): Forecast {
  const points = (value: unknown, max: number, band: boolean): Point[] => {
    if (!Array.isArray(value) || value.length > max) throw invalid();
    return value.map((p: Record<string, unknown>) => {
      if (typeof p?.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) throw invalid();
      return band ? { date: p.date, balance: int(p.balance), lower: int(p.lower), upper: int(p.upper) } : { date: p.date, balance: int(p.balance) };
    });
  };
  const history = points(body.history, 15, false);
  if (!history.length) throw invalid();
  return { cash: int(body.cash), days: int(body.days), activeDays: int(body.activeDays), history, future: points(body.future, 7, true) };
}

/** L'IA commente la prevision de caisse ; elle ne la calcule pas. */
export async function explainCashForecast(auth: OrganizationAuthContext, body: Record<string, unknown>): Promise<{ answer: string; mode: 'ai' | 'deterministic'; model?: string; errorCode?: string }> {
  if (!fullFinance(auth)) throw Errors.forbidden();
  const forecast = parseForecast(body ?? {});
  const example = body?.exemple === true;
  const settings = await financeSettings(auth);
  if (!example) {
    // Le point de depart doit etre la caisse reelle, pas un chiffre saisi par le client.
    const { summary } = await financeSummary(auth, 90);
    if (summary.cash !== forecast.cash) throw Errors.conflict('FORECAST_STALE', 'La caisse a changé depuis l’ouverture de la page. Actualisez puis réessayez.');
  }
  const units = (v: number) => v / 10 ** settings.decimals;
  const fmt = (v: number) => new Intl.NumberFormat('fr-TN', { style: 'currency', currency: settings.currency, minimumFractionDigits: settings.decimals }).format(units(v));
  const last = forecast.future.at(-1);
  const lowest = forecast.future.reduce<Point | undefined>((p, v) => !p || v.balance < p.balance ? v : p, undefined);
  const context = {
    currency: settings.currency,
    example,
    cashToday: units(forecast.cash),
    historyDays: forecast.days,
    activeDays: forecast.activeDays,
    last14Days: forecast.history.map(p => ({ date: p.date, balance: units(p.balance) })),
    next7Days: forecast.future.map(p => ({ date: p.date, estimate: units(p.balance), low: units(p.lower!), high: units(p.upper!) })),
    lowestPoint: lowest ? { date: lowest.date, estimate: units(lowest.balance), low: units(lowest.lower!) } : null,
    model: 'Régression ridge sur la tendance et le jour de la semaine (84 jours maximum), plage = 80e percentile des erreurs de backtesting. Espèces uniquement : virements et factures non réglées exclus.',
  };
  try {
    const answer = await askNvidiaNim([
      { role: 'system', content: 'Tu es le conseiller financier de RestoStock pour un restaurant ou un fournisseur en Tunisie. On te donne une prévision de caisse à 7 jours déjà calculée par un modèle statistique : ne recalcule rien et n’invente aucun chiffre. Réponds en français, en texte simple sans markdown, en deux parties : un paragraphe de 3 phrases maximum qui explique la tendance, le point bas (date et montant) et l’incertitude (plage basse), puis exactement trois actions concrètes pour la semaine, chacune sur une ligne commençant par « → ». Si next7Days est vide, explique que l’historique est insuffisant et comment l’enrichir. Une prévision n’est pas une certitude ; tu ne remplaces pas un comptable.' },
      { role: 'user', content: `Prévision de caisse (montants en ${settings.currency}) : ${JSON.stringify(context)}` },
    ]);
    return { answer, mode: 'ai', model: loadEnv().nvidia.model };
  } catch (error) {
    if (!(error instanceof NvidiaNimError)) throw error;
    const answer = !last || !lowest
      ? ['L’historique est encore insuffisant pour projeter la caisse.', '→ Enregistrez chaque jour les ventes et dépenses en espèces.', '→ Saisissez un apport initial pour fixer le solde de départ.', '→ Revenez après 35 jours d’activité.']
      : [
        `La caisse passerait de ${fmt(forecast.cash)} aujourd’hui à environ ${fmt(last.balance)} dans 7 jours. Le point bas estimé est de ${fmt(lowest.balance)} le ${lowest.date}, et pourrait descendre jusqu’à ${fmt(lowest.lower!)}.`,
        lowest.lower! < 0 ? '→ Prévoyez un apport ou reportez un achat avant le point bas : la plage basse passe sous zéro.' : '→ Gardez une marge au-dessus de la plage basse avant les gros achats.',
        last.balance < forecast.cash ? '→ Encaissez en priorité les créances clients pour compenser la baisse.' : '→ Profitez de la hausse pour régler les factures fournisseurs les plus anciennes.',
        '→ Comptez la caisse chaque soir pour que la prévision reste fiable.',
      ];
    return { answer: answer.join('\n'), mode: 'deterministic', errorCode: error.message };
  }
}
