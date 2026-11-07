"use client";
import { useEffect, useState } from "react";
import { ZeroHash } from "ethers";
import { api, apiUpload } from "@/lib/api-client";
import { connectWallet, metamask, traceContract, walletError } from "@/lib/trace/wallet";
import { STATUS_LABEL, STEP_LABEL, shortHex, type TraceDeployment, type TraceLot, type TraceRestaurant, type TraceStep, type TraceWallet } from "@/lib/trace/types";

const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm";
const primary = "rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50";
const secondary = "rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 disabled:opacity-50";
const STEPS: { status: TraceLot["status"]; step: TraceStep; tx: keyof TraceLot["transactions"] }[] = [
  { status: "REGISTERED", step: "REGISTER", tx: "register" },
  { status: "SHIPPED", step: "SHIP", tx: "ship" },
  { status: "RECEIVED", step: "RECEIVE", tx: "receive" },
];
const ORDER = { DRAFT: 0, REGISTERED: 1, SHIPPED: 2, RECEIVED: 3 } as const;

type Props = { initialLots: TraceLot[]; initialWallet: TraceWallet; deployment: TraceDeployment; rpcUrl: string; isSupplier: boolean; canReceive: boolean };

export function TraceWorkspace({ initialLots, initialWallet, deployment, rpcUrl, isSupplier, canReceive }: Props) {
  const [lots, setLots] = useState(initialLots);
  const [wallet, setWallet] = useState(initialWallet);
  const [account, setAccount] = useState<string | null>(null);
  const [restaurants, setRestaurants] = useState<TraceRestaurant[] | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState<{ key: string; message: string } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Suit le changement de compte dans MetaMask.
  useEffect(() => {
    const ethereum = metamask();
    if (!ethereum?.on) return;
    const onAccounts = (...args: unknown[]) => setAccount(((args[0] as string[]) ?? [])[0] ?? null);
    ethereum.on("accountsChanged", onAccounts);
    return () => ethereum.removeListener?.("accountsChanged", onAccounts);
  }, []);

  const replaceLot = (lot: TraceLot) => setLots(list => [lot, ...list.filter(l => l.id !== lot.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));

  async function run(key: string, message: string, fn: (step: (m: string) => void) => Promise<void>) {
    setBusy({ key, message }); setError(""); setNotice("");
    try { await fn(m => setBusy({ key, message: m })); }
    catch (e) { setError(walletError(e)); }
    finally { setBusy(null); }
  }

  /** Signataire MetaMask, en verifiant que c'est le compte attendu par le contrat. */
  async function signerFor(expected: string) {
    const { signer, address } = await connectWallet(deployment, rpcUrl);
    setAccount(address);
    if (address.toLowerCase() !== expected.toLowerCase()) throw new Error(`Sélectionnez dans MetaMask le compte ${shortHex(expected)} lié à votre organisation (compte actuel : ${shortHex(address)}).`);
    return traceContract(deployment, signer);
  }

  async function sync(lotId: string, txHash?: string) {
    replaceLot(await api<TraceLot>(`/trace/lots/${lotId}/sync`, { method: "POST", body: txHash ? { txHash } : {} }));
  }

  const connect = () => run("connect", "Connexion à MetaMask…", async () => {
    const { address } = await connectWallet(deployment, rpcUrl);
    setAccount(address);
    setWallet(await api<TraceWallet>(`/trace/wallet?address=${address}`));
  });

  const link = () => run("link", "Signature du message de liaison dans MetaMask…", async step => {
    const { signer, address } = await connectWallet(deployment, rpcUrl);
    setAccount(address);
    const { message } = await api<TraceWallet>(`/trace/wallet?address=${address}`);
    const signature = await signer.signMessage(message!);
    step("Vérification de la signature…");
    setWallet(await api<TraceWallet>("/trace/wallet", { method: "POST", body: { address, signature } }));
    setNotice("Compte MetaMask lié à votre organisation.");
  });

  const register = (lot: TraceLot) => run(lot.id, "Signature de l’enregistrement dans MetaMask…", async step => {
    const contract = await signerFor(lot.supplier.address);
    const hashes = lot.documents.filter(d => d.step === "REGISTER").map(d => d.sha256);
    await contract.registerLot.staticCall(lot.chainLotId, lot.restaurant.address, hashes);
    const tx = await contract.registerLot(lot.chainLotId, lot.restaurant.address, hashes);
    step("Transaction envoyée, en attente du bloc…");
    await tx.wait();
    step("Mise à jour de RestoStock…");
    await sync(lot.id, tx.hash);
    setNotice(`Lot ${lot.lotCode} enregistré sur la blockchain.`);
  });

  const advance = (lot: TraceLot, step: "SHIP" | "RECEIVE", file: File | null) => run(lot.id, "Préparation…", async progress => {
    const contract = await signerFor(step === "SHIP" ? lot.supplier.address : lot.restaurant.address);
    let hash = ZeroHash;
    if (file) {
      progress("Envoi du document…");
      const form = new FormData();
      form.set("step", step);
      form.set("document", file);
      hash = (await apiUpload<{ sha256: string }>(`/trace/lots/${lot.id}/documents`, form)).sha256;
    }
    const method = step === "SHIP" ? contract.markShipped : contract.confirmReceipt;
    await method.staticCall(lot.chainLotId, hash);
    progress("Signature dans MetaMask…");
    const tx = await method(lot.chainLotId, hash);
    progress("Transaction envoyée, en attente du bloc…");
    await tx.wait();
    progress("Mise à jour de RestoStock…");
    await sync(lot.id, tx.hash);
    setNotice(step === "SHIP" ? `Expédition du lot ${lot.lotCode} enregistrée.` : `Réception du lot ${lot.lotCode} confirmée.`);
  });

  async function openForm() {
    setShowForm(true);
    if (!restaurants) {
      try { setRestaurants(await api<TraceRestaurant[]>("/trace/restaurants")); }
      catch (e) { setError((e as Error).message); }
    }
  }

  const create = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const target = event.currentTarget;
    void run("create", "Enregistrement du lot et de ses documents…", async () => {
      const lot = await apiUpload<TraceLot>("/trace/lots", form);
      replaceLot(lot);
      target.reset();
      setShowForm(false);
      setBusy(null);
      await register(lot);
    });
  };

  const mismatch = account && wallet.address && account.toLowerCase() !== wallet.address.toLowerCase();
  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-brand-500/25 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-200">RestoStock Trace</p>
            <h2 className="mt-2 text-3xl font-bold">Du fournisseur au restaurant, chaque étape signée.</h2>
            <p className="mt-2 text-slate-300">Les détails et documents restent dans RestoStock ; l’identifiant du lot, les comptes, les empreintes des documents et les étapes sont inscrits sur la blockchain.</p>
          </div>
          <div className="space-y-2 text-sm">
            <p className="rounded-xl bg-white/10 px-4 py-2 ring-1 ring-white/15">Contrat <span className="font-mono">{shortHex(deployment.address)}</span> · chaîne {deployment.chainId}</p>
            <p className="rounded-xl bg-white/10 px-4 py-2 ring-1 ring-white/15">MetaMask : {account ? <span className="font-mono">{shortHex(account)}</span> : "non connecté"}</p>
          </div>
        </div>
      </section>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-green-50 p-4 text-sm text-green-800">{notice}</p>}
      {busy && <p role="status" className="flex items-center gap-3 rounded-xl bg-indigo-50 p-4 text-sm text-indigo-900"><span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-300 border-t-indigo-700 motion-reduce:animate-none" />{busy.message}</p>}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-900">Compte MetaMask de l’organisation</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          {wallet.address
            ? <span className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-800 ring-1 ring-emerald-200">Lié : <span className="font-mono">{shortHex(wallet.address)}</span></span>
            : <span className="rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-900 ring-1 ring-amber-200">Aucun compte lié</span>}
          {isSupplier && wallet.address && (wallet.authorizedSupplier
            ? <span className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-800 ring-1 ring-emerald-200">Fournisseur autorisé par le contrat</span>
            : <span className="rounded-full bg-rose-50 px-3 py-1 font-medium text-rose-800 ring-1 ring-rose-200">Fournisseur non autorisé : demandez à l’administrateur du contrat</span>)}
          <button onClick={connect} disabled={!!busy} className={secondary}>{account ? "Reconnecter MetaMask" : "Connecter MetaMask"}</button>
          {wallet.canLink && account && (!wallet.address || mismatch) && <button onClick={link} disabled={!!busy} className={primary}>Lier {shortHex(account)} à mon organisation</button>}
        </div>
        {mismatch && <p className="mt-3 text-sm text-amber-800">Le compte sélectionné dans MetaMask n’est pas celui de votre organisation : changez de compte dans MetaMask pour signer.</p>}
        {!wallet.canLink && !wallet.address && <p className="mt-3 text-sm text-slate-600">Le responsable de l’organisation doit lier un compte MetaMask avant toute action.</p>}
      </section>

      {isSupplier && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="font-semibold text-slate-900">Enregistrer un lot</h2><p className="text-sm text-slate-500">Le lot est créé dans RestoStock puis inscrit sur la blockchain par votre signature MetaMask.</p></div>
            {!showForm && <button onClick={openForm} disabled={!wallet.address || !!busy} className={primary}>Nouveau lot</button>}
          </div>
          {showForm && (
            <form onSubmit={create} className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-sm font-medium">Code du lot *<input name="lotCode" required maxLength={60} placeholder="LOT-2026-001" className={field} /></label>
              <label className="text-sm font-medium">Produit *<input name="productName" required maxLength={120} placeholder="Fromage frais" className={field} /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm font-medium">Quantité *<input name="quantity" required type="number" min="0.001" step="0.001" className={field} /></label>
                <label className="text-sm font-medium">Unité *<select name="unit" className={field}>{["kg", "g", "L", "pièce", "caisse"].map(u => <option key={u}>{u}</option>)}</select></label>
              </div>
              <label className="text-sm font-medium">Origine<input name="origin" maxLength={120} placeholder="Cap Bon, Tunisie" className={field} /></label>
              <label className="text-sm font-medium">Date de production<input name="productionDate" type="date" className={field} /></label>
              <label className="text-sm font-medium">Date limite<input name="expiryDate" type="date" className={field} /></label>
              <label className="text-sm font-medium">Conservation<input name="storage" maxLength={120} placeholder="0 à 4 °C" className={field} /></label>
              <label className="text-sm font-medium sm:col-span-2">Restaurant destinataire *
                <select name="restaurantOrganizationId" required className={field} defaultValue="">
                  <option value="" disabled>{restaurants ? (restaurants.length ? "Choisir un restaurant" : "Aucun restaurant n’a lié de compte MetaMask") : "Chargement…"}</option>
                  {restaurants?.map(r => <option key={r.id} value={r.id}>{r.name} · {shortHex(r.address, 4)}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium sm:col-span-2 lg:col-span-3">Documents (certificat, analyse… 4 max, 2 Mo chacun)<input name="documents" type="file" multiple accept="application/pdf,image/png,image/jpeg,image/webp,text/plain" className={field} /></label>
              <label className="text-sm font-medium sm:col-span-2 lg:col-span-3">Notes internes<textarea name="notes" maxLength={1000} rows={2} className={field} /></label>
              <div className="flex gap-3 sm:col-span-2 lg:col-span-3">
                <button disabled={!!busy} className={primary}>Créer et signer dans MetaMask</button>
                <button type="button" onClick={() => setShowForm(false)} className={secondary}>Annuler</button>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Lots suivis ({lots.length})</h2>
          <button onClick={() => void run("refresh", "Actualisation…", async () => setLots(await api<TraceLot[]>("/trace/lots")))} disabled={!!busy} className={secondary}>Actualiser</button>
        </div>
        {lots.length === 0 && <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">{isSupplier ? "Aucun lot pour le moment. Créez-en un avec « Nouveau lot »." : "Aucun lot ne vous a encore été envoyé."}</p>}
        {lots.map(lot => <LotCard key={lot.id} lot={lot} busy={busy?.key === lot.id} locked={!!busy} canReceive={canReceive}
          onRegister={() => void register(lot)} onAdvance={(step, file) => void advance(lot, step, file)}
          onSync={() => void run(lot.id, "Lecture de la blockchain…", () => sync(lot.id))} />)}
      </section>
    </div>
  );
}

function LotCard({ lot, busy, locked, canReceive, onRegister, onAdvance, onSync }: {
  lot: TraceLot; busy: boolean; locked: boolean; canReceive: boolean;
  onRegister: () => void; onAdvance: (step: "SHIP" | "RECEIVE", file: File | null) => void; onSync: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const reached = ORDER[lot.status];
  const action = lot.role === "SUPPLIER" && lot.status === "REGISTERED" ? "SHIP" : lot.role === "RESTAURANT" && canReceive && lot.status === "SHIPPED" ? "RECEIVE" : null;
  return (
    <article className={`rounded-2xl border bg-white p-5 shadow-sm transition ${busy ? "border-indigo-300 ring-2 ring-indigo-100" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-slate-500">{lot.lotCode}</p>
          <h3 className="text-lg font-semibold text-slate-900">{lot.product.name} · {lot.product.quantity} {lot.product.unit}</h3>
          <p className="text-sm text-slate-600">{lot.supplier.name} → {lot.restaurant.name}{lot.product.expiryDate ? ` · DLC ${lot.product.expiryDate}` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/trace/${lot.id}`} target="_blank" rel="noreferrer" className={secondary}>Historique & QR</a>
          <button onClick={onSync} disabled={locked} className={secondary} title="Relire l’état du lot sur la blockchain">Vérifier</button>
        </div>
      </div>

      <ol className="mt-5 grid gap-3 sm:grid-cols-3">
        {STEPS.map((s, i) => {
          const done = reached >= i + 1;
          const tx = lot.transactions[s.tx];
          return (
            <li key={s.step} className={`rounded-xl border p-3 ${done ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}>
              <p className={`flex items-center gap-2 text-sm font-semibold ${done ? "text-emerald-900" : "text-slate-500"}`}>
                <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${done ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-600"}`}>{done ? "✓" : i + 1}</span>{STATUS_LABEL[s.status]}
              </p>
              {tx && <p className="mt-1 font-mono text-xs text-slate-600" title={tx.hash}>bloc {tx.blockNumber} · {shortHex(tx.hash, 5)}</p>}
            </li>
          );
        })}
      </ol>

      {lot.chainMismatch && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">Écart avec la blockchain : {lot.chainMismatch}</p>}

      {lot.documents.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
          {lot.documents.map(d => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <span><span className="text-slate-500">{STEP_LABEL[d.step]} · </span><a className="font-medium text-brand-800 underline" href={`/api/trace/documents/${d.id}`}>{d.name}</a></span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${d.anchored ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`} title={d.sha256}>{d.anchored ? "Empreinte sur la blockchain" : "Pas encore ancrée"}</span>
            </li>
          ))}
        </ul>
      )}

      {lot.status === "DRAFT" && lot.role === "SUPPLIER" && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          Ce lot n’est pas encore sur la blockchain.
          <button onClick={onRegister} disabled={locked} className={primary}>Enregistrer sur la blockchain</button>
        </div>
      )}
      {action && (
        <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl bg-brand-50 p-4">
          <label className="text-sm font-medium text-brand-950">{action === "SHIP" ? "Bon de livraison (facultatif)" : "PV de réception (facultatif)"}
            <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp,text/plain" onChange={e => setFile(e.target.files?.[0] ?? null)} className={field} />
          </label>
          <button onClick={() => onAdvance(action, file)} disabled={locked} className={primary}>{action === "SHIP" ? "Déclarer l’expédition" : "Confirmer la réception"}</button>
        </div>
      )}
    </article>
  );
}
