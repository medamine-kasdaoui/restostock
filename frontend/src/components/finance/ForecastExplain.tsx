'use client';
import { useState } from 'react';
import { api } from '@/lib/api-client';
import type { BalancePoint, Projection } from '@/lib/cash-forecast';
import type { HealthExplanation } from '@/lib/finance-health';
import { AiExplanation } from './AiExplanation';

type Forecast = { cash: number; days: number; activeDays: number; history: BalancePoint[]; future: Projection[] };

/** Bouton « Expliquer avec l'IA » : l'IA commente la prevision affichee, sans la recalculer. */
export function ForecastExplain({ forecast, example }: { forecast: Forecast; example: boolean }) {
  const [explanation, setExplanation] = useState<HealthExplanation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function explain() {
    setLoading(true); setError('');
    try {
      const { cash, days, activeDays, history, future } = forecast;
      setExplanation(await api<HealthExplanation>('/finance/forecast', { method: 'POST', body: { exemple: example, cash, days, activeDays, history, future } }));
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }
  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-slate-900 to-brand-900 p-5 text-white">
        <div>
          <h2 className="font-semibold">Que signifie cette prévision ?</h2>
          <p className="mt-1 text-sm text-slate-300">L’IA résume la tendance, le point bas et propose trois actions pour la semaine.</p>
        </div>
        <button onClick={() => void explain()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition hover:bg-brand-50 disabled:opacity-60">
          <span aria-hidden="true" className="text-brand-600">✦</span>{loading ? 'Analyse en cours…' : explanation ? 'Relancer l’explication' : 'Expliquer avec l’IA'}
        </button>
      </section>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
      <AiExplanation loading={loading} explanation={explanation} footer="L’IA commente une prévision calculée par un modèle statistique. Une prévision n’est pas une certitude ; elle ne modifie aucune donnée." />
    </div>
  );
}
