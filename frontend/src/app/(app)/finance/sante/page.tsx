import Link from 'next/link';
import { apiGet, requireMe } from '@/lib/api-server';
import { canAny } from '@/lib/permissions';
import { Forbidden, PageHeader } from '@/components/ui/States';
import type { FinanceHealth } from '@/lib/finance-health';
import { FinanceHealthView } from '@/components/finance/FinanceHealthView';

export const metadata = { title: 'Santé financière' };

export default async function HealthPage({ searchParams }: { searchParams: Promise<{ exemple?: string }> }) {
  const me = await requireMe();
  if (!canAny(me.user, ['analytics.view', 'supplier.payments.manage'])) return <Forbidden/>;
  const demo = (await searchParams).exemple === '1';
  const data = await apiGet<FinanceHealth>(demo ? '/finance/health?exemple=1' : '/finance/health');
  if (!data) return <p>Données indisponibles.</p>;
  return <>
    <Link href="/finance" className="text-sm font-medium text-brand-700">← Vue d’ensemble Finance</Link>
    <PageHeader
      title="Santé financière"
      description="Une note sur 100, ce qui la compose et les opérations à vérifier en priorité."
      actions={<Link className="rounded-lg border bg-white px-3 py-2 text-sm font-medium text-brand-800" href={demo ? '/finance/sante' : '/finance/sante?exemple=1'}>{demo ? 'Revenir à mes données' : 'Voir un exemple'}</Link>}
    />
    {demo && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Exemple fictif : aucune donnée de votre organisation n’est utilisée ni modifiée.</p>}
    <FinanceHealthView key={`${me.user.organizationId}-${demo}`} initial={data}/>
  </>;
}
