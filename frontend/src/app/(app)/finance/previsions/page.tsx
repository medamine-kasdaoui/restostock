import Link from 'next/link';
import { apiGet, requireMe } from '@/lib/api-server';
import { canAny } from '@/lib/permissions';
import { Forbidden, StatCard } from '@/components/ui/States';
import type { FinanceData, FinanceFlow } from '@/lib/finance';
import { cashForecast } from '@/lib/cash-forecast';
import { CashForecastChart } from '@/components/finance/CashForecastChart';
import { ForecastExplain } from '@/components/finance/ForecastExplain';

function example(asOf: string, decimals: number): FinanceFlow[] {
  return Array.from({ length: 63 }, (_, i) => {
    const date = new Date(Date.parse(asOf) - (63-i)*86400000).toISOString();
    const amount = Math.round(([17,21,-31,13,-9,38,24][i%7] + Math.sin(i*2)*13) * 10**decimals);
    return {id:String(i),date,amount,method:'CASH',source:'EXAMPLE',label:'Simulation'};
  });
}

export default async function ForecastPage({searchParams}:{searchParams:Promise<{exemple?:string}>}) {
  const me = await requireMe();
  if (!canAny(me.user,['analytics.view','supplier.payments.manage'])) return <Forbidden/>;
  const data = await apiGet<FinanceData>('/finance/summary?days=90');
  if (!data || data.summary.cash === null) return <p>Données de caisse indisponibles.</p>;
  const demo = (await searchParams).exemple === '1';
  const flows = demo ? example(data.to,data.decimals) : data.flows;
  const balance = demo ? 1050*10**data.decimals : data.summary.cash;
  const forecast = cashForecast(flows,balance,data.to,data.timezone);
  const money = (v:number) => new Intl.NumberFormat('fr-TN',{style:'currency',currency:data.currency,minimumFractionDigits:data.decimals}).format(v / 10**data.decimals);
  const last = forecast.future.at(-1);
  const lowest = forecast.future.reduce<typeof last>((p,v) => !p || v.balance<p.balance ? v:p,undefined);
  const date = (s:string) => new Date(s+'T12:00:00Z').toLocaleDateString('fr-FR',{day:'numeric',month:'short',timeZone:'UTC'});
  return <main className="space-y-5">
    <Link href="/finance" className="text-sm font-medium text-brand-700">← Vue d’ensemble Finance</Link>
    <header className="rounded-2xl bg-slate-900 p-6 text-white sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-widest text-teal-300">Finance · {demo?'Simulation':data.organizationName}</p>
      <h1 className="mt-2 text-3xl font-bold">Prévision de caisse</h1>
      <p className="mt-2 text-slate-300">Solde des espèces estimé pour les sept prochains jours.</p>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <span>{demo?'Exemple fictif · aucune écriture enregistrée': 'Données du restaurant'} · {date(forecast.history.at(-1)!.date)}</span>
      <Link className="rounded-lg border bg-white px-3 py-2 font-medium text-brand-800" href={demo?'/finance/previsions':'/finance/previsions?exemple=1'}>{demo?'Revenir à ma caisse':'Voir un exemple'}</Link>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      <StatCard label="Caisse actuelle" value={money(balance)} hint="Espèces enregistrées à cet instant"/>
      <StatCard label="Estimation à J+7" value={last?money(last.balance):'—'} hint={last?date(last.date):'En attente de données'}/>
      <StatCard label="Point bas estimé" value={lowest?money(lowest.balance):'—'} hint={lowest?date(lowest.date):'Sur les 7 jours à venir'}/>
    </div>
    {!last && <section className="rounded-xl border border-amber-200 bg-amber-50 p-5"><h2 className="font-semibold">Historique insuffisant pour projeter la caisse</h2><p className="mt-2 text-sm">Le modèle utilise au moins 35 jours terminés, dont 8 jours avec mouvements en espèces et une activité dans les 14 derniers jours. Historique disponible : {forecast.days} jours, dont {forecast.activeDays} actifs.</p></section>}
    <CashForecastChart history={forecast.history} future={forecast.future} currency={data.currency} decimals={data.decimals}/>
    <ForecastExplain key={String(demo)} example={demo} forecast={forecast}/>
    <details className="rounded-xl border bg-white p-5 text-sm"><summary className="cursor-pointer font-semibold">Comment lire cette prévision ?</summary><p className="mt-3">À chaque ouverture, une régression locale apprend la tendance des flux nets en espèces et les variations selon le jour de la semaine sur un maximum de 84 jours terminés. Le solde actuel sert de point de départ. Les virements et les factures non réglées sont exclus.</p><p className="mt-2">La plage autour de la courbe reflète les erreurs constatées en rejouant le modèle sur des dates passées (80ᵉ percentile des écarts absolus à chaque horizon). Des dépenses exceptionnelles peuvent dépasser cette plage.</p></details>
  </main>;
}
