import Link from 'next/link';
import { apiGet, requireMe } from '@/lib/api-server';
import { canAny } from '@/lib/permissions';
import { Forbidden, PageHeader } from '@/components/ui/States';
import type { FinanceHealth } from '@/lib/finance-health';
import { AnomalyDetector } from '@/components/finance/AnomalyDetector';

export const metadata = { title: 'Détecteur d’anomalies' };

export default async function AnomaliesPage({ searchParams }: { searchParams: Promise<{ exemple?: string }> }) {
  const me = await requireMe();
  if (!canAny(me.user, ['analytics.view', 'supplier.payments.manage'])) return <Forbidden/>;
  const demo = (await searchParams).exemple === '1';
  const data = await apiGet<FinanceHealth>(demo ? '/finance/health?exemple=1' : '/finance/health');
  if (!data) return <p>Données indisponibles.</p>;
  return <>
    <Link href="/finance" className="text-sm font-medium text-brand-700">← Vue d’ensemble Finance</Link>
    <PageHeader
      title="Détecteur d’anomalies"
      description="Les opérations des 90 derniers jours qui sortent de l’ordinaire, classées par priorité."
      actions={<Link className="rounded-lg border bg-white px-3 py-2 text-sm font-medium text-brand-800" href={demo ? '/finance/anomalies' : '/finance/anomalies?exemple=1'}>{demo ? 'Revenir à mes données' : 'Voir un exemple'}</Link>}
    />
    {demo && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Exemple fictif : aucune donnée de votre organisation n’est utilisée ni modifiée.</p>}
    <AnomalyDetector key={`${me.user.organizationId}-${demo}`} anomalies={data.anomalies} currency={data.currency} decimals={data.decimals} timezone={data.timezone} full/>
    <details className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
      <summary className="cursor-pointer font-semibold text-slate-900">Comment les anomalies sont-elles détectées ?</summary>
      <ul className="mt-3 list-disc space-y-1 pl-5">
        <li>Montant inhabituel : une dépense, un achat ou un retrait des 30 derniers jours plus de deux fois supérieur à la médiane de son type et très éloigné de l’écart habituel (score robuste supérieur à 3,5).</li>
        <li>Doublon possible : même fournisseur et même montant à trois jours d’intervalle au plus.</li>
        <li>Journée de caisse : solde net en espèces d’une journée récente très éloigné des 90 derniers jours.</li>
        <li>Soldes anciens : créances clients et factures non réglées depuis plus de 30 jours (prioritaires après 60 jours).</li>
        <li>Commandes annulées : montants encaissés sur des commandes annulées ou refusées.</li>
      </ul>
    </details>
  </>;
}
