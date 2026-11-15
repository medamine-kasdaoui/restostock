"use client";
import { BrowserProvider, getAddress } from "ethers";
import { api } from "@/lib/api-client";
import { metamask } from "@/lib/trace/wallet";
import type { MeResponse } from "@/lib/types";

/**
 * Connexion avec MetaMask (« Sign-In with Ethereum », EIP-4361) cote navigateur.
 * MetaMask signe un message fourni par le serveur : aucune transaction, aucun frais.
 */
const REMEMBER = "restostock:metamask-login";

/** Retenu sur cet appareil : la page de connexion se lancera seule au deverrouillage de MetaMask. */
export function rememberWalletLogin(on: boolean) {
  try { if (on) localStorage.setItem(REMEMBER, "1"); else localStorage.removeItem(REMEMBER); } catch { /* stockage indisponible */ }
}
export function walletLoginRemembered() {
  try { return localStorage.getItem(REMEMBER) === "1"; } catch { return false; }
}

async function sign(purpose: "LOGIN" | "LINK") {
  const ethereum = metamask();
  if (!ethereum) throw new Error("MetaMask n’est pas installé dans ce navigateur.");
  // Ouvre MetaMask si besoin (deverrouillage + autorisation du site).
  const accounts = (await ethereum.request({ method: "eth_requestAccounts" })) as string[];
  if (!accounts?.[0]) throw new Error("Aucun compte MetaMask disponible.");
  const address = getAddress(accounts[0]);
  const { nonce, message } = await api<{ nonce: string; message: string }>("/auth/wallet/challenge", { method: "POST", body: { address, purpose } });
  const signature = await (await new BrowserProvider(ethereum).getSigner(address)).signMessage(message);
  return { address, nonce, signature };
}

export async function loginWithMetaMask(): Promise<MeResponse> {
  const me = await api<MeResponse>("/auth/wallet/login", { method: "POST", body: await sign("LOGIN") });
  rememberWalletLogin(true);
  return me;
}

export async function linkMetaMask(): Promise<{ address: string }> {
  const linked = await api<{ address: string }>("/auth/wallet", { method: "POST", body: await sign("LINK") });
  rememberWalletLogin(true);
  return linked;
}

export function walletLoginError(error: unknown): string {
  const e = error as { code?: number | string; message?: string };
  if (e.code === 4001 || e.code === "ACTION_REJECTED") return "Signature refusée dans MetaMask.";
  if (e.code === -32002) return "Une demande est déjà ouverte dans MetaMask : cliquez sur l’icône du renard.";
  return e.message ?? "Connexion MetaMask impossible.";
}
