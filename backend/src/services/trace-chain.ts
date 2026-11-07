/**
 * Lecture du contrat LotTraceability (RestoStock Trace) depuis le backend.
 * Le backend ne signe jamais : les transactions sont signees dans MetaMask par
 * le fournisseur ou le restaurant. Ici on relit l'etat et les recus de
 * transaction sur le noeud (Ganache) pour mettre MongoDB a jour sans faire
 * confiance au navigateur.
 */
import { readFileSync, statSync } from 'node:fs';
import { Contract, JsonRpcProvider, getAddress, id, type InterfaceAbi, type Log } from 'ethers';
import { AppError } from '../lib/errors';
import { loadEnv } from '../lib/env';
import { TraceStep } from '../models/trace-lot';

export type TraceDeployment = { address: string; chainId: number; deployBlock: number; abi: InterfaceAbi };
export const CHAIN_STATUS = ['NONE', 'REGISTERED', 'SHIPPED', 'RECEIVED'] as const;
export type ChainStatus = (typeof CHAIN_STATUS)[number];
export type ChainLot = { supplier: string; restaurant: string; status: ChainStatus; registeredAt: number; shippedAt: number; receivedAt: number; documents: string[] };

const notDeployed = () => new AppError(503, 'TRACE_NOT_DEPLOYED', 'Le contrat RestoStock Trace n’est pas déployé. Lancez Ganache puis « npm run deploy » dans blockchain/.');
const unreachable = () => new AppError(503, 'TRACE_CHAIN_UNAVAILABLE', 'Blockchain injoignable : vérifiez que Ganache est lancé.');

let cache: { file: string; mtimeMs: number; deployment: TraceDeployment } | null = null;
let providerCache: { url: string; chainId: number; provider: JsonRpcProvider } | null = null;

/** Relu si `truffle migrate` a reecrit le fichier (nouvelle adresse) depuis la derniere lecture. */
export function loadDeployment(): TraceDeployment {
  const file = loadEnv().trace.deploymentFile;
  let mtimeMs: number;
  try { mtimeMs = statSync(file).mtimeMs; } catch { throw notDeployed(); }
  if (cache?.file === file && cache.mtimeMs === mtimeMs) return cache.deployment;
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<TraceDeployment>;
  if (typeof raw.address !== 'string' || !Number.isInteger(raw.chainId) || !Array.isArray(raw.abi)) throw notDeployed();
  const deployment = { address: getAddress(raw.address), chainId: raw.chainId!, deployBlock: Number(raw.deployBlock ?? 0), abi: raw.abi };
  cache = { file, mtimeMs, deployment };
  return deployment;
}

function contract() {
  const deployment = loadDeployment();
  const url = loadEnv().trace.rpcUrl;
  if (providerCache?.url !== url || providerCache.chainId !== deployment.chainId) {
    providerCache = { url, chainId: deployment.chainId, provider: new JsonRpcProvider(url, deployment.chainId, { staticNetwork: true }) };
  }
  return { deployment, provider: providerCache.provider, trace: new Contract(deployment.address, deployment.abi, providerCache.provider) };
}

async function onChain<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); }
  catch (error) {
    if (error instanceof AppError) throw error;
    throw unreachable();
  }
}

/** Identifiant bytes32 du lot dans le contrat. */
export function chainLotIdFor(lotId: string): string {
  return id(`restostock-trace:${lotId}`);
}

export async function readChainLot(chainLotId: string): Promise<ChainLot> {
  const { trace } = contract();
  return onChain(async () => {
    const [lot, documents] = await Promise.all([trace.getLot(chainLotId), trace.getDocuments(chainLotId)]);
    return {
      supplier: lot.supplier as string,
      restaurant: lot.restaurant as string,
      status: CHAIN_STATUS[Number(lot.status)] ?? 'NONE',
      registeredAt: Number(lot.registeredAt),
      shippedAt: Number(lot.shippedAt),
      receivedAt: Number(lot.receivedAt),
      documents: (documents as string[]).map(d => d.toLowerCase()),
    };
  });
}

export async function isAuthorizedSupplier(address: string): Promise<boolean> {
  const { trace } = contract();
  return onChain(async () => Boolean(await trace.authorizedSuppliers(address)));
}

const EVENT_STEP: Record<string, TraceStep> = { LotRegistered: TraceStep.REGISTER, LotShipped: TraceStep.SHIP, LotReceived: TraceStep.RECEIVE };

/**
 * Verifie un recu de transaction sur le noeud : envoyee au contrat, reussie, et
 * emettant l'evenement d'etape de CE lot. Renvoie l'etape et son bloc, sinon null.
 */
export async function readStepTransaction(txHash: string, chainLotId: string): Promise<{ step: TraceStep; hash: string; blockNumber: number; at: Date } | null> {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) throw new AppError(400, 'VALIDATION_ERROR', 'Hash de transaction invalide.');
  const { deployment, provider, trace } = contract();
  return onChain(async () => {
    const receipt = await provider.getTransactionReceipt(txHash);
    if (!receipt || receipt.status !== 1 || receipt.to?.toLowerCase() !== deployment.address.toLowerCase()) return null;
    for (const log of receipt.logs as readonly Log[]) {
      const parsed = trace.interface.parseLog(log);
      const step = parsed && EVENT_STEP[parsed.name];
      if (!step || String(parsed.args.lotId).toLowerCase() !== chainLotId.toLowerCase()) continue;
      const block = await provider.getBlock(receipt.blockNumber);
      return { step, hash: receipt.hash, blockNumber: receipt.blockNumber, at: new Date(Number(block?.timestamp ?? 0) * 1000) };
    }
    return null;
  });
}
