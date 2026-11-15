import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import type { InterfaceAbi } from "ethers";
import { loadTraceDeployment, traceRpcUrl } from "@/lib/trace/deployment";
import { STATUS_LABEL, shortHex, type PublicTraceLot } from "@/lib/trace/types";
import { TraceHistory } from "@/components/trace/TraceHistory";

export const metadata = { title: "Historique du lot · RestoStock Trace" };
const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4200";

/** Page publique ouverte par le QR code d'un lot : aucune connexion requise. */
export default async function PublicTracePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const res = await fetch(`${BACKEND_URL}/api/public/trace/${encodeURIComponent(id)}`, { cache: "no-store" }).catch(() => null);
  if (res?.status === 404 || res?.status === 400) notFound();
  const deployment = await loadTraceDeployment();
  if (!res?.ok || !deployment) {
    return <main className="mx-auto max-w-3xl p-6"><p className="rounded-xl bg-amber-50 p-5 text-amber-950">Historique indisponible : le serveur RestoStock ou la blockchain locale ne répond pas.</p></main>;
  }
  const lot = (await res.json()) as PublicTraceLot;

  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const url = `${origin}/trace/${lot.id}`;
  const qr = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f172a", light: "#ffffff" } });
  const p = lot.product;

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
      <header className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-700 text-lg font-bold text-white">R</span>
        <div><p className="text-xs font-semibold uppercase tracking-widest text-brand-700">RestoStock Trace</p><p className="text-sm text-slate-500">Historique public du lot</p></div>
      </header>

      <section className="grid gap-6 rounded-3xl bg-slate-950 p-6 text-white sm:grid-cols-[1fr_auto] sm:p-8">
        <div>
          <p className="font-mono text-sm text-brand-200">{lot.lotCode}</p>
          <h1 className="mt-1 text-3xl font-bold">{p.name}</h1>
          <p className="mt-1 text-slate-300">{p.quantity} {p.unit}{p.origin ? ` · ${p.origin}` : ""}</p>
          <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-slate-400">Fournisseur</dt><dd className="font-medium">{lot.supplier.name}</dd></div>
            <div><dt className="text-slate-400">Restaurant</dt><dd className="font-medium">{lot.restaurant.name}</dd></div>
            {p.productionDate && <div><dt className="text-slate-400">Production</dt><dd>{p.productionDate}</dd></div>}
            {p.expiryDate && <div><dt className="text-slate-400">Date limite</dt><dd>{p.expiryDate}</dd></div>}
            {p.storage && <div><dt className="text-slate-400">Conservation</dt><dd>{p.storage}</dd></div>}
            <div><dt className="text-slate-400">Statut</dt><dd className="font-semibold text-brand-200">{STATUS_LABEL[lot.status]}</dd></div>
          </dl>
        </div>
        <figure className="mx-auto w-44 rounded-2xl bg-white p-3 text-center sm:mx-0">
          <div className="[&>svg]:h-auto [&>svg]:w-full" role="img" aria-label="QR code de cette page" dangerouslySetInnerHTML={{ __html: qr }} />
          <figcaption className="mt-2 text-xs text-slate-600">Scannez pour ouvrir cet historique</figcaption>
        </figure>
      </section>

      {lot.chainMismatch && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-900">RestoStock signale un écart : {lot.chainMismatch}</p>}
      <TraceHistory lot={lot} abi={deployment.abi as InterfaceAbi} rpcUrl={traceRpcUrl()} />

      <footer className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500">
        Contrat <span className="font-mono">{lot.contract.address}</span> · chaîne {lot.contract.chainId} · identifiant du lot <span className="font-mono">{shortHex(lot.chainLotId, 10)}</span>.
        Les documents restent privés : seules leurs empreintes SHA-256 sont publiques.
      </footer>
    </main>
  );
}
