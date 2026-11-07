import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { TraceDeployment } from "./types";

/**
 * Adresse, chainId et ABI du contrat LotTraceability, ecrits par
 * `npm run deploy` (restostock-backend/blockchain) dans trace-deployment.json.
 * Lu a chaque requete : un nouveau deploiement est pris en compte sans redemarrer.
 */
export async function loadTraceDeployment(): Promise<TraceDeployment | null> {
  const file = process.env.TRACE_DEPLOYMENT_FILE ?? path.join(process.cwd(), "trace-deployment.json");
  try {
    const raw = JSON.parse(await readFile(/*turbopackIgnore: true*/ file, "utf8")) as Partial<TraceDeployment>;
    if (typeof raw.address !== "string" || !Number.isInteger(raw.chainId) || !Array.isArray(raw.abi)) return null;
    return { address: raw.address, chainId: raw.chainId!, deployBlock: Number(raw.deployBlock ?? 0), abi: raw.abi };
  } catch {
    return null;
  }
}

/** Noeud Ethereum lu par la page publique (Ganache en local). */
export const traceRpcUrl = () => process.env.NEXT_PUBLIC_TRACE_RPC_URL ?? "http://127.0.0.1:8545";
