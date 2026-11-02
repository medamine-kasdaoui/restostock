'use client';
import { useEffect, useState } from 'react';
import type { HealthAnomaly, HealthSeverity } from '@/lib/finance-health';

const SEVERITY: Record<HealthSeverity, { label: string; bar: string; badge: string; tile: string }> = {
  high: { label: 'Prioritaire', bar: 'bg-rose-500', badge: 'bg-rose-50 text-rose-700 ring-rose-200', tile: 'from-rose-500 to-rose-600' },
  medium: { label: 'À vérifier', bar: 'bg-amber-400', badge: 'bg-amber-50 text-amber-800 ring-amber-200', tile: 'from-amber-400 to-orange-500' },
  low: { label: 'Information', bar: 'bg-sky-400', badge: 'bg-sky-50 text-sky-700 ring-sky-200', tile: 'from-sky-400 to-sky-600' },
};
const TYPES: Record<string, string> = {
  UNUSUAL_AMOUNT: 'Montants inhabituels',
  DUPLICATE: 'Doublons possibles',
  CASH_DAY: 'Journées de caisse',
  OLD_RECEIVABLE: 'Créances anciennes',
  OLD_PAYABLE: 'Factures en attente',
  CANCELLED_PAID: 'Commandes annulées',
};

/**
 * Liste filtrable des anomalies. `full` ajoute les totaux par priorite et le
 * filtre par type (page dediee) ; sinon version compacte (bilan de sante).
 */
export function AnomalyDetector({ anomalies, currency, decimals, timezone, full = false }: { anomalies: HealthAnomaly[]; currency: string; decimals: number; timezone: string; full?: boolean }) {
  const [severity, setSeverity] = useState<'all' | HealthSeverity>('all');
  const [type, setType] = useState('all');
  const [mounted, setMounted] = useState(false);
  useEffect(() => { const t = setTimeout(() => setMounted(true), 30); return () => clearTimeout(t); }, []);

  const money = (v: number) => new Intl.NumberFormat('fr-TN', { style: 'currency', currency, minimumFractionDigits: decimals }).format(v / 10 ** decimals);
  const date = (v: string) => new Date(v).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: timezone });
  const counts = { high: 0, medium: 0, low: 0 };
  const totals = { high: 0, medium: 0, low: 0 };
  for (const a of anomalies) { counts[a.severity]++; totals[a.severity] += a.amount; }
  const types = Object.keys(TYPES).filter(t => anomalies.some(a => a.type === t));
  const shown = anomalies.filter(a => (severity === 'all' || a.severity === severity) && (type === 'all' || a.type === type));
  const reveal = (i: number) => ({ className: `transition duration-500 ease-out motion-reduce:transition-none ${mounted ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'}`, style: { transitionDelay: `${Math.min(i, 12) * 50}ms` } });
  const chip = (active: boolean) => `rounded-lg px-3 py-1.5 font-medium transition ${active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`;

  return (
    <div className="space-y-4">
      {full && (
        <div className="grid gap-3 sm:grid-cols-3">
          {(['high', 'medium', 'low'] as const).map((s, i) => (
            <button key={s} onClick={() => setSeverity(severity === s ? 'all' : s)} aria-pressed={severity === s} style={reveal(i).style}
              className={`${reveal(i).className} rounded-2xl bg-gradient-to-br ${SEVERITY[s].tile} p-5 text-left text-white shadow-sm ring-offset-2 transition hover:shadow-md ${severity === s ? 'ring-2 ring-slate-900' : ''}`}>
              <p className="text-sm font-medium text-white/85">{SEVERITY[s].label}</p>
              <p className="mt-1 text-4xl font-bold tabular-nums">{counts[s]}</p>
              <p className="mt-1 text-sm text-white/85">{counts[s] ? `${money(totals[s])} concernés` : 'Aucun point'}</p>
            </button>
          ))}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{full ? 'Points à vérifier' : 'Détecteur d’anomalies'}</h2>
            <p className="text-sm text-slate-500">Montants inhabituels, doublons possibles, soldes anciens et journées de caisse atypiques.</p>
          </div>
          <div role="group" aria-label="Filtrer par priorité" className="flex flex-wrap rounded-xl bg-slate-100 p-1 text-sm">
            {(['all', 'high', 'medium', 'low'] as const).map(s => (
              <button key={s} onClick={() => setSeverity(s)} aria-pressed={severity === s} className={chip(severity === s)}>
                {s === 'all' ? `Tout (${anomalies.length})` : `${SEVERITY[s].label} (${counts[s]})`}
              </button>
            ))}
          </div>
        </div>
        {full && types.length > 1 && (
          <div role="group" aria-label="Filtrer par type" className="mt-4 flex flex-wrap gap-2 text-sm">
            {['all', ...types].map(t => (
              <button key={t} onClick={() => setType(t)} aria-pressed={type === t}
                className={`rounded-full border px-3 py-1 transition ${type === t ? 'border-brand-700 bg-brand-50 font-semibold text-brand-800' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                {t === 'all' ? 'Tous les types' : `${TYPES[t]} (${anomalies.filter(a => a.type === t).length})`}
              </button>
            ))}
          </div>
        )}
        {shown.length === 0 ? (
          <div className="mt-6 flex flex-col items-center rounded-xl bg-emerald-50/60 px-4 py-10 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-700">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
            </span>
            <p className="mt-3 font-semibold text-emerald-900">{anomalies.length ? 'Rien dans cette catégorie' : 'Aucune anomalie détectée'}</p>
            <p className="mt-1 text-sm text-emerald-800">Les opérations des 90 derniers jours ne présentent pas d’écart notable.</p>
          </div>
        ) : (
          <ul className="mt-5 space-y-3">
            {shown.map((a, i) => (
              <li key={a.id} style={reveal(i).style} className={`${reveal(i).className} relative overflow-hidden rounded-xl border border-slate-200 bg-white py-4 pl-6 pr-4 transition hover:border-slate-300 hover:shadow-sm`}>
                <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1.5 ${SEVERITY[a.severity].bar}`} />
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${SEVERITY[a.severity].badge}`}>{SEVERITY[a.severity].label}</span>
                      <h3 className="font-semibold text-slate-900">{a.title}</h3>
                    </div>
                    <p className="mt-1.5 break-words text-sm text-slate-600">{a.detail}</p>
                    <p className="mt-1 text-xs text-slate-400">{date(a.date)}{a.reference ? ` · ${a.reference}` : ''}</p>
                  </div>
                  <p className="text-lg font-bold tabular-nums text-slate-900">{money(a.amount)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-xs text-slate-500">Une anomalie est un point à vérifier, pas une erreur avérée.</p>
      </section>
    </div>
  );
}
