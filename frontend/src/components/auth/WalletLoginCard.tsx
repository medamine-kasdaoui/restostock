"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { shortHex } from "@/lib/trace/types";
import { linkMetaMask, rememberWalletLogin, walletLoginError } from "@/lib/wallet-login";
import { Button } from "../ui/Button";
import { Card, CardTitle } from "../ui/Card";
import { Alert } from "../ui/States";

/** « Mon compte » : lier ou retirer le compte MetaMask utilise pour se connecter. */
export function WalletLoginCard() {
  const [address, setAddress] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    api<{ address: string | null }>("/auth/wallet").then(r => setAddress(r.address)).catch(() => setAddress(null));
  }, []);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); } catch (e) { setError(walletLoginError(e)); } finally { setBusy(false); }
  }
  const link = () => run(async () => {
    setAddress((await linkMetaMask()).address);
    setNotice("Compte lié : vous pouvez maintenant vous connecter avec MetaMask.");
  });
  const unlink = () => run(async () => {
    await api("/auth/wallet", { method: "DELETE" });
    rememberWalletLogin(false);
    setAddress(null);
    setNotice("Connexion MetaMask retirée.");
  });

  return (
    <Card>
      <CardTitle>Connexion avec MetaMask</CardTitle>
      <p className="mb-4 text-sm text-slate-600">
        Liez votre compte MetaMask pour vous connecter sans mot de passe : déverrouillez MetaMask sur la page de connexion, puis confirmez la signature.
      </p>
      {error && <div className="mb-3"><Alert tone="error">{error}</Alert></div>}
      {notice && <div className="mb-3"><Alert tone="success">{notice}</Alert></div>}
      <div className="flex flex-wrap items-center gap-3">
        {address === undefined ? <span className="text-sm text-slate-500">Chargement…</span>
          : address ? <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">Lié : <span className="font-mono">{shortHex(address)}</span></span>
          : <span className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-600">Aucun compte lié</span>}
        <Button type="button" variant={address ? "secondary" : "primary"} onClick={() => void link()} disabled={busy}>
          {busy ? "Signature dans MetaMask…" : address ? "Lier un autre compte" : "Lier mon compte MetaMask"}
        </Button>
        {address && <Button type="button" variant="secondary" onClick={() => void unlink()} disabled={busy}>Retirer</Button>}
      </div>
      <p className="mt-3 text-xs text-slate-500">Le compte lié est celui sélectionné dans MetaMask au moment de la signature.</p>
    </Card>
  );
}
