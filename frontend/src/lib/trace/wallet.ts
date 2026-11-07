"use client";
import { BrowserProvider, Contract, getAddress, isError, type Eip1193Provider, type InterfaceAbi, type JsonRpcSigner } from "ethers";
import type { TraceDeployment } from "./types";

/**
 * MetaMask (EIP-1193) cote navigateur : connexion, bon reseau (Ganache) et
 * contrat LotTraceability signe par le compte selectionne.
 */
type EthereumWindow = Window & { ethereum?: Eip1193Provider & { on?: (event: string, fn: (...args: unknown[]) => void) => void; removeListener?: (event: string, fn: (...args: unknown[]) => void) => void } };

export function metamask() {
  return typeof window === "undefined" ? undefined : (window as EthereumWindow).ethereum;
}

/** Ajoute Ganache a MetaMask si besoin, puis bascule dessus. */
async function ensureChain(ethereum: Eip1193Provider, chainId: number, rpcUrl: string) {
  const hex = "0x" + chainId.toString(16);
  try {
    await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch (error) {
    if ((error as { code?: number }).code !== 4902) throw error;
    await ethereum.request({
      method: "wallet_addEthereumChain",
      params: [{ chainId: hex, chainName: "Ganache local (RestoStock Trace)", rpcUrls: [rpcUrl], nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 } }],
    });
  }
}

export async function connectWallet(deployment: Pick<TraceDeployment, "chainId">, rpcUrl: string): Promise<{ signer: JsonRpcSigner; address: string }> {
  const ethereum = metamask();
  if (!ethereum) throw new Error("MetaMask n’est pas installé dans ce navigateur.");
  await ethereum.request({ method: "eth_requestAccounts" });
  await ensureChain(ethereum, deployment.chainId, rpcUrl);
  const signer = await new BrowserProvider(ethereum).getSigner();
  return { signer, address: getAddress(await signer.getAddress()) };
}

export function traceContract(deployment: TraceDeployment, signer: JsonRpcSigner) {
  return new Contract(deployment.address, deployment.abi as InterfaceAbi, signer);
}

/** Message lisible pour un refus MetaMask ou un revert du contrat. */
export function walletError(error: unknown): string {
  if (isError(error, "ACTION_REJECTED")) return "Opération refusée dans MetaMask.";
  const e = error as { reason?: string; shortMessage?: string; info?: { error?: { message?: string } }; message?: string; code?: number };
  if (e.code === 4001) return "Opération refusée dans MetaMask.";
  if (e.reason) return `Refusé par le contrat : ${e.reason}`;
  const nested = e.info?.error?.message ?? e.shortMessage ?? e.message ?? "Erreur inconnue.";
  const reverted = /reverted with reason string '([^']+)'|revert(?:ed)? (.+)$/.exec(nested);
  return reverted ? `Refusé par le contrat : ${reverted[1] ?? reverted[2]}` : nested;
}
