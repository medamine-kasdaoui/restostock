'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api-client';
import type { FinanceHealth, HealthExplanation, HealthFactorId, HealthGrade } from '@/lib/finance-health';
import { AnomalyDetector } from './AnomalyDetector';
import { AiExplanation } from './AiExplanation';

const GRADES: Record<HealthGrade, { label: string; from: string; to: string; chip: string; summary: string }> = {
  EXCELLENT: { label: 'Excellente santé', from: '#34d399', to: '#14b8a6', chip: 'bg-emerald-400/15 text-emerald-200 ring-emerald-300/30', summary: 'Les indicateurs sont au vert. Continuez à surveiller les points ci-dessous.' },
  GOOD: { label: 'Bonne santé', from: '#2dd4bf', to: '#38bdf8', chip: 'bg-sky-400/15 text-sky-200 ring-sky-300/30', summary: 'La situation est saine, avec quelques points à améliorer.' },
  FRAGILE: { label: 'Santé fragile', from: '#fbbf24', to: '#fb923c', chip: 'bg-amber-400/15 text-amber-200 ring-amber-300/30', summary: 'Plusieurs indicateurs demandent votre attention cette semaine.' },
  CRITICAL: { label: 'Situation critique', from: '#fb7185', to: '#f43f5e', chip: 'bg-rose-400/15 text-rose-200 ring-rose-300/30', summary: 'La trésorerie est sous tension : agissez sur les points prioritaires.' },
};
const ICONS: Record<HealthFactorId, ReactNode> = {
  runway: <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h12A1.5 1.5 0 0 1 19 6.5V8M3 7.5v9A2.5 2.5 0 0 0 5.5 19h13a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 18.5 8H5.5A2.5 2.5 0 0 1 3 5.5m13 7.5h.01"/>,
  margin: <path d="M12 4v16m-7-4 3-7 3 7a3 3 0 0 1-6 0Zm8 0 3-7 3 7a3 3 0 0 1-6 0ZM6 9h12"/>,
  receivables: <path d="M12 4v10m0 0-4-4m4 4 4-4M4 15v2.5A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V15"/>,
  payables: <path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1-1.5ZM14 3.5V8h4M9 12h6m-6 4h4"/>,
  trend: <path d="M4 19h16M5 15l4-4 3 3 7-7m0 0h-4m4 0v4"/>,
  losses: <path d="M5 7h14m-9 4v6m4-6v6M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/>,
};

const tone = (score: number) => score >= 70 ? { bar: 'bg-emerald-500', text: 'text-emerald-700', soft: 'bg-emerald-50' } : score >= 40 ? { bar: 'bg-amber-400', text: 'text-amber-700', soft: 'bg-amber-50' } : { bar: 'bg-rose-500', text: 'text-rose-700', soft: 'bg-rose-50' };

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

/** Jauge 270° : l'arc et le chiffre montent ensemble jusqu'a la note. */
function Gauge({ score, grade }: { score: number | null; grade: HealthGrade | null }) {
  const reduced = useReducedMotion();
  const [animated, setShown] = useState(0);
  const shown = reduced && score !== null ? score : animated;
  useEffect(() => {
    if (score === null || reduced) return;
    let frame = 0;
    const start = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / 1400);
      setShown(Math.round(score * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [score, reduced]);
  const r = 88, c = 2 * Math.PI * r, arc = c * 0.75;
  const colors = grade ? GRADES[grade] : { from: '#64748b', to: '#94a3b8' };
  return (
    <div className="relative mx-auto w-56 shrink-0 sm:w-64">
      <svg viewBox="0 0 220 200" className="w-full" role="img" aria-label={score === null ? 'Note indisponible' : `Note de santé financière : ${score} sur 100`}>
        <defs>
          <linearGradient id="health-gauge" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor={colors.from} />
            <stop offset="1" stopColor={colors.to} />
          </linearGradient>
          <filter id="health-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6" /></filter>
        </defs>
        <g transform="rotate(135 110 110)">
          <circle cx="110" cy="110" r={r} fill="none" stroke="rgb(255 255 255 / 0.1)" strokeWidth="16" strokeLinecap="round" strokeDasharray={`${arc} ${c}`} />
          {score !== null && <>
            <circle cx="110" cy="110" r={r} fill="none" stroke="url(#health-gauge)" strokeWidth="16" strokeLinecap="round" strokeDasharray={`${arc * shown / 100} ${c}`} filter="url(#health-glow)" opacity="0.55" />
            <circle cx="110" cy="110" r={r} fill="none" stroke="url(#health-gauge)" strokeWidth="16" strokeLinecap="round" strokeDasharray={`${arc * shown / 100} ${c}`} />
          </>}
        </g>
        {[0, 25, 50, 75, 100].map(v => {
          const a = (135 + 270 * v / 100) * Math.PI / 180;
          return <circle key={v} cx={110 + 108 * Math.cos(a)} cy={110 + 108 * Math.sin(a)} r="1.6" fill="rgb(255 255 255 / 0.35)" />;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pb-4 text-center">
        <span className="text-6xl font-bold tabular-nums tracking-tight text-white sm:text-7xl">{score === null ? '—' : shown}</span>
        <span className="text-sm font-medium text-slate-300">{score === null ? 'données insuffisantes' : 'sur 100'}</span>
      </div>
    </div>
  );
}

export function FinanceHealthView({ initial }: { initial: FinanceHealth }) {
  const [data, setData] = useState(initial);
  const [explanation, setExplanation] = useState<HealthExplanation | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [mounted, setMounted] = useState(false);
  useEffect(() => { const t = setTimeout(() => setMounted(true), 30); return () => clearTimeout(t); }, []);

  const date = (v: string) => new Date(v).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: data.timezone });
  const grade = data.grade ? GRADES[data.grade] : null;
  const weakest = data.factors.filter(f => f.score !== null).sort((a, b) => a.score! - b.score!)[0];

  async function refresh() {
    setRefreshing(true); setError('');
    try { setData(await api<FinanceHealth>(data.example ? '/finance/health?exemple=1' : '/finance/health')); setExplanation(null); }
    catch (e) { setError((e as Error).message); }
    finally { setRefreshing(false); }
  }
  async function explain() {
    setExplaining(true); setError('');
    try { setExplanation(await api<HealthExplanation>('/finance/health', { method: 'POST', body: { exemple: data.example } })); }
    catch (e) { setError((e as Error).message); }
    finally { setExplaining(false); }
  }
  const reveal = (i: number) => ({ className: `transition duration-500 ease-out motion-reduce:transition-none ${mounted ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'}`, style: { transitionDelay: `${i * 60}ms` } });

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 p-6 text-white shadow-xl sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full blur-3xl" style={{ background: grade?.from ?? '#64748b', opacity: 0.22 }} />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 right-0 h-80 w-80 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="relative flex flex-col items-center gap-6 lg:flex-row lg:gap-10">
          <Gauge score={data.score} grade={data.grade} />
          <div className="w-full min-w-0 flex-1 text-center lg:text-left">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-200">Bilan de santé · {data.organizationName}</p>
            <h2 className="mt-3 text-3xl font-bold sm:text-4xl">{grade?.label ?? 'Pas encore de note'}</h2>
            <p className="mx-auto mt-2 max-w-xl text-slate-300 lg:mx-0">
              {grade ? grade.summary : 'Enregistrez quelques semaines de règlements, de dépenses et de mouvements de caisse pour obtenir une note fiable.'}
              {weakest && weakest.score! < 60 && <> Point faible principal : <strong className="text-white">{weakest.label.toLowerCase()}</strong>.</>}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs font-medium lg:justify-start">
              {grade && <span className={`rounded-full px-3 py-1 ring-1 ${grade.chip}`}>{data.score}/100</span>}
              <span className="rounded-full bg-white/10 px-3 py-1 text-slate-200 ring-1 ring-white/15">{data.anomalies.length} point{data.anomalies.length > 1 ? 's' : ''} à vérifier</span>
              <span className="rounded-full bg-white/10 px-3 py-1 text-slate-200 ring-1 ring-white/15">Indicateurs mesurés : {data.coverage} %</span>
              <span className="rounded-full bg-white/10 px-3 py-1 text-slate-200 ring-1 ring-white/15">Mis à jour le {date(data.generatedAt)}</span>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-3 lg:justify-start">
              <button onClick={() => void explain()} disabled={explaining} className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-900 shadow-lg shadow-brand-900/40 transition hover:bg-brand-50 disabled:opacity-60">
                <span aria-hidden="true" className="text-brand-600">✦</span>{explaining ? 'Analyse en cours…' : explanation ? 'Relancer l’explication' : 'Expliquer avec l’IA'}
              </button>
              <button onClick={() => void refresh()} disabled={refreshing} className="rounded-xl border border-white/20 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-60">{refreshing ? 'Actualisation…' : 'Actualiser'}</button>
            </div>
          </div>
        </div>
      </section>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}

      <AiExplanation loading={explaining} explanation={explanation} footer="L’IA commente une note calculée par des règles vérifiables. Elle ne modifie aucune donnée et ne remplace pas votre comptable." />

      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Ce qui compose la note</h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.factors.map((f, i) => {
            const t = f.score === null ? null : tone(f.score);
            return (
              <article key={f.id} style={reveal(i).style} className={`${reveal(i).className} rounded-2xl border border-slate-200 bg-white p-5 shadow-sm`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className={`grid h-10 w-10 place-items-center rounded-xl ${t?.soft ?? 'bg-slate-100'} ${t?.text ?? 'text-slate-500'}`}>
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[f.id]}</svg>
                    </span>
                    <div><h3 className="font-semibold text-slate-900">{f.label}</h3><p className="text-xs text-slate-500">Poids {f.weight} %</p></div>
                  </div>
                  <span className={`text-2xl font-bold tabular-nums ${t?.text ?? 'text-slate-400'}`}>{f.score ?? '—'}</span>
                </div>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={f.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={f.score ?? undefined}>
                  {t && <div className={`h-full rounded-full ${t.bar} transition-[width] duration-1000 ease-out motion-reduce:transition-none`} style={{ width: mounted ? `${f.score}%` : '0%' }} />}
                </div>
                <p className="mt-3 text-sm font-medium text-slate-800">{f.value}</p>
                <p className="mt-1 text-sm leading-6 text-slate-500">{f.score === null ? 'Non compté dans la note : ' : ''}{f.advice}</p>
              </article>
            );
          })}
        </div>
      </section>

      <AnomalyDetector anomalies={data.anomalies} currency={data.currency} decimals={data.decimals} timezone={data.timezone} />

      <details className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
        <summary className="cursor-pointer font-semibold text-slate-900">Comment la note est-elle calculée ?</summary>
        <p className="mt-3">Six indicateurs sont notés de 0 à 100 à partir des 90 derniers jours, puis pondérés : autonomie de caisse et équilibre des flux (25 % chacun), créances et factures à régler (15 % chacun), tendance des encaissements et pertes de stock (10 % chacun). Un indicateur sans données n’est pas compté ; en dessous de 50 % d’indicateurs mesurés, aucune note n’est affichée.</p>
        <p className="mt-2">Les anomalies sont détectées par un écart robuste à la médiane (insensible aux valeurs extrêmes) et par des règles simples : même fournisseur et même montant à moins de trois jours, soldes ouverts depuis plus de 30 jours. L’IA ne calcule rien : elle explique le résultat.</p>
      </details>
    </div>
  );
}
