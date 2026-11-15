import type { HealthExplanation } from '@/lib/finance-health';

/**
 * Panneau de reponse de l'IA : un paragraphe d'explication, puis les lignes
 * commencant par « → » affichees comme actions numerotees.
 */
export function AiExplanation({ loading, explanation, footer }: { loading: boolean; explanation: HealthExplanation | null; footer: string }) {
  if (!loading && !explanation) return null;
  const lines = explanation?.answer.split('\n').map(l => l.trim()).filter(Boolean) ?? [];
  const actions = lines.filter(l => l.startsWith('→'));
  return (
    <section aria-live="polite" className="rounded-2xl bg-gradient-to-r from-brand-500 via-sky-400 to-indigo-400 p-px shadow-sm">
      <div className="rounded-[15px] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900"><span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-700">✦</span>Lecture du conseiller</h2>
          {explanation && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">{explanation.mode === 'ai' ? `IA · ${explanation.model}` : 'Mode de secours (règles)'}</span>}
        </div>
        {loading ? (
          <div className="mt-4 space-y-3 motion-safe:animate-pulse" aria-label="Analyse en cours">
            <div className="h-3 w-11/12 rounded bg-slate-200" /><div className="h-3 w-4/5 rounded bg-slate-200" /><div className="h-3 w-2/3 rounded bg-slate-200" />
          </div>
        ) : explanation && <>
          {explanation.mode === 'deterministic' && explanation.errorCode && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">L’IA n’a pas répondu ({explanation.errorCode}). Voici la lecture calculée par les règles.</p>}
          <div className="mt-4 space-y-2 text-sm leading-7 text-slate-700">
            {lines.filter(l => !l.startsWith('→')).map((l, i) => <p key={i}>{l}</p>)}
          </div>
          {actions.length > 0 && (
            <ol className="mt-4 grid gap-3 sm:grid-cols-3">
              {actions.map((l, i) => (
                <li key={i} className="flex gap-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-800">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-700 text-xs font-bold text-white">{i + 1}</span>{l.replace(/^→\s*/, '')}
                </li>
              ))}
            </ol>
          )}
          <p className="mt-4 text-xs text-slate-500">{footer}</p>
        </>}
      </div>
    </section>
  );
}
