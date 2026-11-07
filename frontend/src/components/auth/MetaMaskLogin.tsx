"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clearPrivateOfflineCache } from "@/lib/pwa-cache";
import { metamask } from "@/lib/trace/wallet";
import { loginWithMetaMask, walletLoginError, walletLoginRemembered } from "@/lib/wallet-login";
import { nextPage } from "../forms/LoginForm";
import { Alert } from "../ui/States";

/**
 * Bouton « Se connecter avec MetaMask ». Si cet appareil s'est deja connecte
 * avec MetaMask, deverrouiller MetaMask (saisir son mot de passe) declenche
 * la demande de signature automatiquement : un clic sur « Confirmer » suffit.
 */
export function MetaMaskLogin() {
  const router = useRouter();
  const [installed, setInstalled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  async function signIn() {
    if (running.current) return;
    running.current = true;
    setBusy(true); setError(null);
    try {
      const me = await loginWithMetaMask();
      await clearPrivateOfflineCache();
      router.replace(nextPage(me));
      router.refresh();
    } catch (e) {
      setError(walletLoginError(e));
      setBusy(false);
      running.current = false;
    }
  }

  useEffect(() => {
    const ethereum = metamask();
    const detect = setTimeout(() => setInstalled(Boolean(ethereum)), 0);
    if (!ethereum?.on) return () => clearTimeout(detect);
    // MetaMask verrouille : le site ne voit aucun compte. Au deverrouillage, il
    // recoit « accountsChanged » avec le compte : c'est le signal de connexion.
    let locked = true;
    ethereum.request({ method: "eth_accounts" }).then(a => { locked = !(a as string[])?.length; }).catch(() => {});
    const onAccounts = (...args: unknown[]) => {
      const accounts = (args[0] as string[]) ?? [];
      if (!accounts.length) { locked = true; return; }
      if (locked && walletLoginRemembered()) void signIn();
      locked = false;
    };
    ethereum.on("accountsChanged", onAccounts);
    return () => { clearTimeout(detect); ethereum.removeListener?.("accountsChanged", onAccounts); };
    // signIn ne depend que de refs et du routeur : un seul abonnement suffit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-slate-400"><span className="h-px flex-1 bg-slate-200" />ou<span className="h-px flex-1 bg-slate-200" /></div>
      {error && <Alert tone="error">{error}</Alert>}
      <button type="button" onClick={() => void signIn()} disabled={busy || installed === false}
        className="flex min-h-11 w-full items-center justify-center gap-3 rounded-lg border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm font-semibold text-orange-900 transition hover:bg-orange-100 disabled:opacity-60">
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true"><path fill="#E2761B" d="M21.3 2 13.2 8l1.5-3.5L21.3 2Z"/><path fill="#E4761B" d="m2.7 2 8 6.1-1.4-3.6L2.7 2Zm15.7 14-2.2 3.3 4.6 1.3 1.3-4.5-3.7-.1Zm-15.6.1 1.3 4.5 4.6-1.3L6.5 16l-3.7.1Z"/><path fill="#F6851B" d="m8.4 10.4-1.3 1.9 4.6.2-.2-4.9-3.1 2.8Zm7.2 0-3.2-2.9-.1 5 4.6-.2-1.3-1.9ZM8.7 19.3l2.8-1.3-2.4-1.9-.4 3.2Zm3.8-1.3 2.8 1.3-.4-3.2-2.4 1.9Z"/></svg>
        {busy ? "Signature dans MetaMask…" : installed === false ? "MetaMask n’est pas installé" : "Se connecter avec MetaMask"}
      </button>
      <p className="text-center text-xs text-slate-500">Une signature gratuite, sans transaction. Liez d’abord votre compte dans « Mon compte ».</p>
    </div>
  );
}
