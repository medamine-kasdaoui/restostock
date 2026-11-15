"use client";
import { useEffect, useState } from "react";
import { Contract, JsonRpcProvider, type EventLog, type InterfaceAbi } from "ethers";
import { STATUS_LABEL, STEP_LABEL, shortHex, type PublicTraceLot, type TraceStep } from "@/lib/trace/types";

type ChainEvent = { step: TraceStep; actor: string; documents: string[]; txHash: string; blockNumber: number; at: number };
type ChainState = { status: number; supplier: string; restaurant: string; documents: string[]; events: ChainEvent[] };
const CHAIN_STATUS = ["DRAFT", "REGISTERED", "SHIPPED", "RECEIVED"] as const;
const EVENTS: { name: string; step: TraceStep; actor: string }[] = [
  { name: "LotRegistered", step: "REGISTER", actor: "supplier" },
  { name: "LotShipped", step: "SHIP", actor: "supplier" },
  { name: "LotReceived", step: "RECEIVE", actor: "restaurant" },
];

/**
 * Historique lu DIRECTEMENT sur la blockchain depuis le navigateur (sans MetaMask),
 * puis compare aux donnees de RestoStock : le visiteur n'a pas a croire le serveur.
 */
export function TraceHistory({ lot, abi, rpcUrl }: { lot: PublicTraceLot; abi: InterfaceAbi; rpcUrl: string }) {
  const [chain, setChain] = useState<ChainState | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const provider = new JsonRpcProvider(rpcUrl, lot.contract.chainId, { staticNetwork: true });
    const contract = new Contract(lot.contract.address, abi, provider);
    let active = true;
    (async () => {
      const [state, documents] = await Promise.all([contract.getLot(lot.chainLotId), contract.getDocuments(lot.chainLotId)]);
      const events: ChainEvent[] = [];
      for (const e of EVENTS) {
        const logs = await contract.queryFilter(contract.filters[e.name](lot.chainLotId), lot.contract.deployBlock);
        for (const log of logs as EventLog[]) {
          const block = await log.getBlock();
          const args = log.args as unknown as Record<string, unknown>;
          events.push({
            step: e.step,
            actor: String(args[e.actor]),
            documents: e.step === "REGISTER" ? (args.documentHashes as string[]) : [String(args.documentHash)].filter(h => !/^0x0+$/.test(h)),
            txHash: log.transactionHash,
            blockNumber: log.blockNumber,
            at: block.timestamp * 1000,
          });
        }
      }
      if (active) setChain({ status: Number(state.status), supplier: state.supplier, restaurant: state.restaurant, documents: (documents as string[]).map(d => d.toLowerCase()), events });
    })().catch(() => { if (active) setError(`Blockchain injoignable depuis cet appareil (${rpcUrl}).`); });
    return () => { active = false; provider.destroy(); };
  }, [lot, abi, rpcUrl]);

  const chainStatus = chain ? CHAIN_STATUS[chain.status] ?? "DRAFT" : null;
  const checks = chain ? [
    { ok: chainStatus === lot.status, label: `Étape sur la blockchain : ${STATUS_LABEL[chainStatus!]}` },
    { ok: chain.status === 0 || chain.supplier.toLowerCase() === lot.supplier.address.toLowerCase(), label: `Fournisseur ${shortHex(chain.supplier)}` },
    { ok: chain.status === 0 || chain.restaurant.toLowerCase() === lot.restaurant.address.toLowerCase(), label: `Restaurant ${shortHex(chain.restaurant)}` },
    { ok: lot.documents.filter(d => d.anchored).every(d => chain.documents.includes(d.sha256.toLowerCase())), label: `${chain.documents.length} empreinte(s) de document sur la blockchain` },
  ] : [];
  const verified = checks.length > 0 && checks.every(c => c.ok) && chain!.status > 0;
  const date = (ms: number) => new Date(ms).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-5">
      <section aria-live="polite" className={`rounded-2xl p-5 ${error ? "bg-amber-50 text-amber-950" : !chain ? "bg-slate-100 text-slate-700" : verified ? "bg-emerald-50 text-emerald-950" : "bg-rose-50 text-rose-950"}`}>
        <h2 className="font-semibold">{error ? "Vérification impossible" : !chain ? "Lecture de la blockchain…" : verified ? "✓ Historique vérifié sur la blockchain" : chain.status === 0 ? "Lot pas encore inscrit sur la blockchain" : "⚠ Écart entre RestoStock et la blockchain"}</h2>
        {error && <p className="mt-1 text-sm">{error}</p>}
        {checks.length > 0 && <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">{checks.map(c => <li key={c.label}>{c.ok ? "✓" : "✗"} {c.label}</li>)}</ul>}
      </section>

      <ol className="relative space-y-4 border-l-2 border-slate-200 pl-6">
        {(["REGISTER", "SHIP", "RECEIVE"] as TraceStep[]).map(step => {
          const event = chain?.events.find(e => e.step === step);
          const docs = lot.documents.filter(d => d.step === step);
          return (
            <li key={step} className="relative">
              <span className={`absolute -left-[33px] top-1 grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold ${event ? "bg-emerald-600 text-white" : "bg-slate-300 text-white"}`}>{event ? "✓" : ""}</span>
              <div className={`rounded-xl border p-4 ${event ? "border-emerald-200 bg-white" : "border-dashed border-slate-300 bg-slate-50"}`}>
                <p className="font-semibold text-slate-900">{STEP_LABEL[step]}</p>
                {event ? (
                  <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm text-slate-700 sm:grid-cols-[auto_1fr]">
                    <dt className="text-slate-500">Date</dt><dd>{date(event.at)}</dd>
                    <dt className="text-slate-500">Signé par</dt><dd className="break-all font-mono text-xs">{event.actor}</dd>
                    <dt className="text-slate-500">Transaction</dt><dd className="break-all font-mono text-xs">{event.txHash} (bloc {event.blockNumber})</dd>
                  </dl>
                ) : <p className="mt-1 text-sm text-slate-500">{chain ? "Étape pas encore réalisée." : "—"}</p>}
                {docs.length > 0 && (
                  <ul className="mt-3 space-y-1 text-sm">
                    {docs.map(d => {
                      const onChain = chain?.documents.includes(d.sha256.toLowerCase());
                      return <li key={d.id} className="flex flex-wrap items-center gap-2"><span className="font-medium">{d.name}</span><span className="break-all font-mono text-xs text-slate-500">SHA-256 {shortHex(d.sha256, 8)}</span>{chain && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${onChain ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{onChain ? "empreinte vérifiée" : "non ancrée"}</span>}</li>;
                    })}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
