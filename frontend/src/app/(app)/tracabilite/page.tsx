import { apiGet, ServerApiError, requireMe } from "@/lib/api-server";
import { canAny, Permission } from "@/lib/permissions";
import { moduleById } from "@/lib/modules";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { loadTraceDeployment, traceRpcUrl } from "@/lib/trace/deployment";
import type { TraceLot, TraceWallet } from "@/lib/trace/types";
import { TraceWorkspace } from "@/components/trace/TraceWorkspace";

export const metadata = { title: "RestoStock Trace" };

export default async function TracePage() {
  const me = await requireMe();
  if (!canAny(me.user, moduleById("tracabilite").anyOf)) return <Forbidden />;
  const deployment = await loadTraceDeployment();
  const header = <PageHeader title="RestoStock Trace" description="Traçabilité des lots alimentaires, du fournisseur au restaurant, sur la blockchain." />;
  if (!deployment) return <>{header}<NotReady /></>;
  let data: [TraceLot[] | null, TraceWallet | null];
  try {
    data = await Promise.all([apiGet<TraceLot[]>("/trace/lots"), apiGet<TraceWallet>("/trace/wallet")]);
  } catch (error) {
    if (error instanceof ServerApiError && error.status === 503) return <>{header}<NotReady message={error.message} /></>;
    throw error;
  }
  const [lots, wallet] = data;
  return <>{header}<TraceWorkspace key={me.user.organizationId} initialLots={lots ?? []} initialWallet={wallet!} deployment={deployment} rpcUrl={traceRpcUrl()}
    isSupplier={wallet!.organizationType === "SUPPLIER" && me.user.permissions.includes(Permission.SUPPLIER_ORDERS_MANAGE)}
    canReceive={me.user.permissions.includes(Permission.PURCHASE_RECEIVE)} /></>;
}

function NotReady({ message }: { message?: string }) {
  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
      <h2 className="font-semibold">Blockchain locale indisponible</h2>
      <p className="mt-2">{message ?? "Le contrat LotTraceability n’est pas encore déployé."} Dans <code>restostock-backend/blockchain</code> :</p>
      <pre className="mt-3 overflow-x-auto rounded-lg bg-white p-3 text-xs">npm run ganache   # terminal séparé{"\n"}npm run deploy</pre>
    </section>
  );
}
