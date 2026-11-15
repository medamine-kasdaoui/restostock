"use client";

/* Supplier photo URLs are optional and may be hosted by any supplier; keep the raw URL instead of requiring a fixed image-host allowlist. */
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, EmptyState } from "@/components/ui/States";
import { api } from "@/lib/api-client";
import { formatTnd } from "@/lib/currency.mjs";
import { Permission } from "@/lib/permissions";
import { canAddToPurchaseCart, defaultReceiptDraft, marketplaceTabs, purchaseTabForStatus, remainingPurchaseQuantity } from "./marketplace-policy.mjs";

type MarketplaceUser = { role: string | null; permissions: string[]; organizationType: "RESTAURANT" | "SUPPLIER" | null };
type Product = { id: string; supplierOrganizationId: string; supplierName: string; name: string; unit: string; priceTnd: number; available: boolean; photoUrl: string | null };
type Supplier = { id: string; name: string; activity?: string | null };
type PurchaseLine = { id: string; productId: string; productName: string; unit: string; unitPriceTnd: number; quantity: number; receivedQuantity: number; acceptedQuantity: number; cancelledQuantity: number; remainingQuantity: number; lineTotalTnd: number };
type PurchasePayment = { id: string; amountTnd: number; method: string; recordedAt: string; cancelledAt: string | null; cancellationReason: string | null };
type Receipt = { receiptId: string; receivedAt: string; lines: { productName: string; quantityReceived: number; quantityAccepted: number; discrepancy: string; note: string | null }[] };
type Purchase = { id: string; buyerOrganizationId: string; buyerOrganizationName: string | null; sellerOrganizationId: string; sellerOrganizationName: string | null; status: string; lines: PurchaseLine[]; totalTnd: number; totalReceivedTnd: number; totalAcceptedTnd: number; totalPaidTnd: number; balanceDueTnd: number; payments: PurchasePayment[]; receipts: Receipt[]; rejectionReason: string | null; closureReason: string | null; createdAt: string };
type CatalogResponse = { suppliers: Supplier[]; products: Product[] };
type ReceiptDraft = { received: string; accepted: string; discrepancy: string; note: string };
type ProductDraft = { name: string; unit: string; priceTnd: string; photoUrl: string };

const STATUS: Record<string, string> = {
  PENDING_APPROVAL: "À valider", SENT_TO_SUPPLIER: "Envoyée au fournisseur", ACCEPTED: "Acceptée",
  PREPARING: "En préparation", SHIPPED: "Expédiée", PARTIALLY_RECEIVED: "Réception partielle",
  RECEIVED: "Réceptionnée", REJECTED: "Refusée", CANCELLED: "Annulée", CLOSED: "Clôturée",
};
const METHOD: Record<string, string> = { CASH: "Espèces", TRANSFER: "Virement noté", CHEQUE: "Chèque noté", OTHER: "Autre" };
const blankProduct: ProductDraft = { name: "", unit: "kg", priceTnd: "", photoUrl: "" };
const card = "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm";
const input = "min-w-0 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const primary = "inline-flex min-h-10 max-w-full items-center justify-center rounded-lg bg-brand-700 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "inline-flex min-h-10 max-w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50";

function productDraft(product: Product): ProductDraft {
  return { name: product.name, unit: product.unit, priceTnd: String(product.priceTnd), photoUrl: product.photoUrl ?? "" };
}

function money(value: number) { return formatTnd(value); }

export function Marketplace({ user }: { user: MarketplaceUser }) {
  const isSupplier = user.organizationType === "SUPPLIER";
  const canCreate = user.permissions.includes(Permission.PURCHASE_REQUEST);
  const canApprove = user.permissions.includes(Permission.PURCHASE_APPROVE);
  const canReceive = user.permissions.includes(Permission.PURCHASE_RECEIVE);
  const canManageCatalog = user.permissions.includes(Permission.SUPPLIER_CATALOG_MANAGE);
  const canPay = user.permissions.includes(Permission.SUPPLIER_PAYMENTS_MANAGE);
  const isPatron = !isSupplier && user.role === "PATRON";
  const canClose = isPatron && canApprove;
  const tabs = useMemo(() => marketplaceTabs(isSupplier).filter(item => {
    if (isSupplier) return item.id === "CATALOG" ? canManageCatalog : item.id === "ORDERS" ? user.permissions.includes(Permission.SUPPLIER_ORDERS_MANAGE) : canPay;
    if (item.id === "CATALOG") return canCreate;
    if (item.id === "REQUESTS") return canCreate || canApprove;
    if (item.id === "RECEIVE") return canReceive;
    return canCreate || user.permissions.includes(Permission.COSTS_VIEW);
  }), [isSupplier, canManageCatalog, canCreate, canApprove, canReceive, canPay, user.permissions]);
  const [tab, setTab] = useState(tabs[0].id);
  const [catalog, setCatalog] = useState<CatalogResponse>({ suppliers: [], products: [] });
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<{ purchaseRequestId: string; buyerOrganizationName: string; status: string; totalReceivedTnd: number; totalAcceptedTnd: number; totalPaidTnd: number; balanceDueTnd: number; payments: PurchasePayment[] }[]>([]);
  const [selectedSupplier, setSelectedSupplier] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [newProduct, setNewProduct] = useState<ProductDraft>(blankProduct);
  const [productEdits, setProductEdits] = useState<Record<string, ProductDraft>>({});
  const [receiptDrafts, setReceiptDrafts] = useState<Record<string, ReceiptDraft>>({});
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, { amount: string; method: string }>>({});
  const [rejectTarget, setRejectTarget] = useState<Purchase | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [paymentCancelTarget, setPaymentCancelTarget] = useState<{ purchase: Purchase; payment: PurchasePayment } | null>(null);
  const [paymentCancelReason, setPaymentCancelReason] = useState("");
  const [closeTarget, setCloseTarget] = useState<Purchase | null>(null);
  const [closeReason, setCloseReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const [catalogData, requestData, paymentData] = await Promise.all([
        canManageCatalog || canCreate ? api<CatalogResponse>("/marketplace/catalog").catch(reason => {
          if (isSupplier || canCreate) throw reason;
          return { suppliers: [], products: [] };
        }) : Promise.resolve({ suppliers: [], products: [] }),
        api<{ items: Purchase[] }>("/marketplace/requests"),
        isSupplier && canPay ? api<{ items: typeof supplierPayments }>("/marketplace/payments") : Promise.resolve({ items: [] as typeof supplierPayments }),
      ]);
      setCatalog(catalogData);
      setPurchases(requestData.items);
      setSupplierPayments(paymentData.items);
      setProductEdits(current => {
        const next = { ...current };
        for (const product of catalogData.products) next[product.id] ??= productDraft(product);
        return next;
      });
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de charger la marketplace.");
    } finally { setLoading(false); }
  }, [canCreate, canManageCatalog, canPay, isSupplier]);

  useEffect(() => {
    const initial = window.setTimeout(() => { void load(); }, 0);
    const timer = window.setInterval(() => { void load(); }, 30000);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, [load]);

  const cartProducts = catalog.products.filter(product => cart[product.id]);
  const cartSupplierId = cartProducts[0]?.supplierOrganizationId ?? "";
  const cartTotal = cartProducts.reduce((total, product) => total + product.priceTnd * cart[product.id], 0);
  const visibleProducts = selectedSupplier ? catalog.products.filter(product => product.supplierOrganizationId === selectedSupplier) : catalog.products;

  async function perform(idValue: string, work: () => Promise<string | void>, success: string) {
    setBusy(idValue); setError(""); setNotice("");
    try { const result = await work(); await load(); setNotice(typeof result === "string" ? result : success); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Action impossible. Réessayez."); }
    finally { setBusy(null); }
  }

  function changeQuantity(product: Product, delta: number) {
    if (!canAddToPurchaseCart(product)) return;
    const hasAnotherSupplier = delta > 0 && cartProducts.some(row => row.supplierOrganizationId !== product.supplierOrganizationId);
    if (hasAnotherSupplier) { setError("Une demande ne peut contenir que les produits d’un seul fournisseur."); return; }
    setCart(current => {
      const quantity = Math.max(0, (current[product.id] ?? 0) + delta);
      const next = { ...current };
      if (quantity === 0) delete next[product.id]; else next[product.id] = quantity;
      setError("");
      return next;
    });
  }

  async function submitPurchase() {
    if (!cartProducts.length || !cartSupplierId) return;
    await perform("cart", async () => {
      await api("/marketplace/requests", { method: "POST", body: { supplierOrganizationId: cartSupplierId, items: cartProducts.map(product => ({ productId: product.id, quantity: cart[product.id] })) } });
      setCart({}); setCartOpen(false); setTab("REQUESTS");
    }, "Demande envoyée au patron pour validation.");
  }

  async function transition(purchase: Purchase, action: string, reason = "") {
    await perform(purchase.id, async () => {
      await api(`/marketplace/requests/${purchase.id}/transitions`, { method: "POST", body: { action, ...(reason ? { reason } : {}) } });
      setRejectTarget(null); setRejectReason("");
    }, action === "approve" ? "Demande validée et envoyée au fournisseur." : action === "ship" ? "Commande marquée comme expédiée." : "Demande mise à jour.");
  }

  async function saveProduct(productId?: string) {
    const draft = productId ? productEdits[productId] : newProduct;
    if (!draft) return;
    await perform(productId ?? "new-product", async () => {
      if (productId) await api(`/marketplace/catalog/products/${productId}`, { method: "PATCH", body: { name: draft.name, unit: draft.unit, priceTnd: Number(draft.priceTnd), photoUrl: draft.photoUrl || null } });
      else {
        await api("/marketplace/catalog/products", { method: "POST", body: { name: draft.name, unit: draft.unit, priceTnd: Number(draft.priceTnd), photoUrl: draft.photoUrl || null, available: true } });
        setNewProduct(blankProduct);
      }
    }, productId ? "Produit modifié." : "Produit ajouté au catalogue.");
  }

  async function toggleAvailability(product: Product) {
    await perform(product.id, async () => {
      await api(`/marketplace/catalog/products/${product.id}`, { method: "PATCH", body: { available: !product.available } });
    }, product.available ? "Produit rendu indisponible." : "Produit disponible dans le catalogue.");
  }

  async function receive(purchase: Purchase) {
    const lines = purchase.lines.map(line => {
      const draft = receiptDrafts[`${purchase.id}:${line.id}`] ?? defaultReceiptDraft(line);
      return { lineId: line.id, quantityReceived: Number(draft.received || 0), quantityAccepted: Number(draft.accepted || 0), discrepancy: draft.discrepancy || "NONE", note: draft.note };
    }).filter(line => line.quantityReceived > 0);
    if (!lines.length) { setError("Indiquez une quantité reçue supérieure à zéro."); return; }
    await perform(purchase.id, async () => {
      const result = await api<{ stock: { mode: string; acceptedItems?: number; skippedItems?: number } }>(`/marketplace/requests/${purchase.id}/receipts`, { method: "POST", body: { lines } });
      const nextDrafts = { ...receiptDrafts };
      for (const line of purchase.lines) delete nextDrafts[`${purchase.id}:${line.id}`];
      setReceiptDrafts(nextDrafts);
      if (result.stock.mode === "SIMULATED") return "Réception enregistrée. Le stock fournisseur n’est pas encore raccordé.";
      if (result.stock.mode === "PARTIAL") return `Réception enregistrée. ${result.stock.acceptedItems ?? 0} ligne(s) ont mis à jour le stock ; ${result.stock.skippedItems ?? 0} ligne(s) utilisent une unité non prise en charge et restent à ajouter au stock manuellement.`;
      return "Réception enregistrée et quantités acceptées ajoutées au stock des ingrédients.";
    }, "Réception enregistrée.");
  }

  async function pay(purchase: Purchase) {
    const draft = paymentDrafts[purchase.id] ?? { amount: String(purchase.balanceDueTnd), method: "CASH" };
    await perform(purchase.id, async () => {
      await api(`/marketplace/requests/${purchase.id}/payments`, { method: "POST", body: { amountTnd: Number(draft.amount), method: draft.method } });
    }, "Paiement enregistré. Aucun virement n’a été exécuté par l’application.");
  }

  async function cancelPayment() {
    if (!paymentCancelTarget || !paymentCancelReason.trim()) return;
    const { purchase, payment } = paymentCancelTarget;
    await perform(purchase.id, async () => {
      await api(`/marketplace/requests/${purchase.id}/payments/${payment.id}/cancel`, { method: "POST", body: { reason: paymentCancelReason.trim() } });
      setPaymentCancelTarget(null); setPaymentCancelReason("");
    }, "Paiement annulé. Le solde a été recalculé.");
  }

  async function closePurchase() {
    if (!closeTarget || !closeReason.trim()) return;
    const purchase = closeTarget;
    await perform(purchase.id, async () => {
      await api(`/marketplace/requests/${purchase.id}/close`, { method: "POST", body: { reason: closeReason.trim() } });
      setCloseTarget(null); setCloseReason("");
    }, "Demande clôturée. Le reliquat a été annulé.");
  }

  const visiblePurchases = purchases.filter(purchase => purchaseTabForStatus(purchase.status, isSupplier) === tab || (isSupplier && tab === "ORDERS" && purchase.status !== "CANCELLED"));
  const supplierProducts = catalog.products;

  return <section className="min-w-0">
    {error && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}
    {notice && <div className="mb-4"><Alert tone="success">{notice}</Alert></div>}
    <nav aria-label="Rubriques Marketplace" className="mb-5 flex min-w-0 flex-wrap gap-2">
      {tabs.map(item => <button key={item.id} type="button" onClick={() => setTab(item.id)} aria-current={tab === item.id ? "page" : undefined} className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold ${tab === item.id ? "border-brand-700 bg-brand-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{item.label}</button>)}
    </nav>

    {loading ? <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Chargement de la marketplace…</div> : <>
      {tab === "CATALOG" && isSupplier && canManageCatalog && <div className="space-y-5">
        <form className={`${card} grid gap-3 sm:grid-cols-2`} onSubmit={event => { event.preventDefault(); void saveProduct(); }}>
          <div className="sm:col-span-2"><h2 className="font-semibold">Ajouter un produit</h2><p className="mt-1 text-sm text-slate-600">Le prix est en DT. La photo reste facultative.</p></div>
          <label className="text-sm font-medium">Nom<input className={`${input} mt-1`} required maxLength={120} value={newProduct.name} onChange={event => setNewProduct({ ...newProduct, name: event.target.value })} /></label>
          <label className="text-sm font-medium">Unité<input className={`${input} mt-1`} required maxLength={40} placeholder="kg, pièce, litre…" value={newProduct.unit} onChange={event => setNewProduct({ ...newProduct, unit: event.target.value })} /></label>
          <label className="text-sm font-medium">Prix unitaire (DT)<input className={`${input} mt-1`} type="number" min="0.001" step="0.001" required value={newProduct.priceTnd} onChange={event => setNewProduct({ ...newProduct, priceTnd: event.target.value })} /></label>
          <label className="text-sm font-medium">Photo (URL HTTPS ou /chemin)<input className={`${input} mt-1`} value={newProduct.photoUrl} onChange={event => setNewProduct({ ...newProduct, photoUrl: event.target.value })} /></label>
          <div className="sm:col-span-2"><button className={primary} disabled={busy === "new-product"}>Ajouter au catalogue</button></div>
        </form>
        {supplierProducts.length === 0 ? <EmptyState title="Votre catalogue est vide" description="Ajoutez vos premiers produits pour les proposer aux restaurants." /> : <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          {supplierProducts.map(product => {
            const draft = productEdits[product.id] ?? productDraft(product);
            return <article key={product.id} className={`${card} space-y-3`}>
              <div className="flex items-start gap-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-center text-xs text-slate-500">{product.photoUrl ? <img src={product.photoUrl} alt={product.name} className="h-full w-full object-cover" /> : "Photo à ajouter"}</div>
                <div className="min-w-0 flex-1"><p className="break-words font-semibold">{product.name}</p><p className="text-sm text-slate-600">{money(product.priceTnd)} / {product.unit}</p><span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${product.available ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{product.available ? "Disponible" : "Indisponible"}</span></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-semibold">Nom<input className={`${input} mt-1`} value={draft.name} onChange={event => setProductEdits({ ...productEdits, [product.id]: { ...draft, name: event.target.value } })} /></label>
                <label className="text-xs font-semibold">Unité<input className={`${input} mt-1`} value={draft.unit} onChange={event => setProductEdits({ ...productEdits, [product.id]: { ...draft, unit: event.target.value } })} /></label>
                <label className="text-xs font-semibold">Prix (DT)<input className={`${input} mt-1`} type="number" min="0.001" step="0.001" value={draft.priceTnd} onChange={event => setProductEdits({ ...productEdits, [product.id]: { ...draft, priceTnd: event.target.value } })} /></label>
                <label className="text-xs font-semibold">Photo URL<input className={`${input} mt-1`} value={draft.photoUrl} onChange={event => setProductEdits({ ...productEdits, [product.id]: { ...draft, photoUrl: event.target.value } })} /></label>
              </div>
              <div className="flex flex-wrap gap-2"><button type="button" className={primary} disabled={busy === product.id} onClick={() => void saveProduct(product.id)}>Enregistrer</button><button type="button" className={secondary} disabled={busy === product.id} onClick={() => void toggleAvailability(product)}>{product.available ? "Rendre indisponible" : "Rendre disponible"}</button></div>
            </article>;
          })}
        </div>}
      </div>}

      {tab === "CATALOG" && !isSupplier && <div className="min-w-0 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-5">
        <div className="min-w-0">
          {catalog.suppliers.length > 0 && <label className="mb-4 block text-sm font-semibold">Filtrer par fournisseur<select className={`${input} mt-1`} value={selectedSupplier} onChange={event => setSelectedSupplier(event.target.value)}><option value="">Tous les fournisseurs</option>{catalog.suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}{supplier.activity ? ` · ${supplier.activity}` : ""}</option>)}</select></label>}
          {visibleProducts.length === 0 ? <EmptyState title="Aucun produit disponible" description="Les fournisseurs actifs n’ont pas encore publié de produits. Revenez après la mise à jour de leur catalogue." /> : <div className="grid min-w-0 grid-cols-1 gap-3 min-[520px]:grid-cols-2">
            {visibleProducts.map(product => <article key={product.id} className={`${card} flex min-w-0 gap-3 ${!product.available ? "opacity-60" : ""}`}>
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-center text-xs text-slate-500">{product.photoUrl ? <img src={product.photoUrl} alt={product.name} className="h-full w-full object-cover" /> : "Photo à ajouter"}</div>
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold">{product.name}</p><p className="text-xs text-slate-500">{product.supplierName}</p><p className="mt-1 text-sm">{money(product.priceTnd)} / {product.unit}</p>
                {!product.available ? <p className="mt-2 text-xs font-semibold text-slate-600">Indisponible</p> : <div className="mt-2 flex items-center gap-2"><button type="button" className={`${secondary} min-h-8 px-2`} aria-label={`Retirer ${product.name}`} onClick={() => changeQuantity(product, -1)}>−</button><span className="min-w-5 text-center text-sm">{cart[product.id] ?? 0}</span><button type="button" className={`${primary} min-h-8 px-2`} aria-label={`Ajouter ${product.name}`} onClick={() => changeQuantity(product, 1)}>+</button></div>}
              </div>
            </article>)}
          </div>}
        </div>
        <CartPanel products={cartProducts} quantities={cart} total={cartTotal} open={cartOpen} setOpen={setCartOpen} onQuantity={changeQuantity} onSubmit={() => void submitPurchase()} busy={busy === "cart"} />
      </div>}

      {(tab === "REQUESTS" || tab === "RECEIVE" || tab === "HISTORY" || tab === "ORDERS") && <div className="space-y-3">
        {visiblePurchases.length === 0 ? <EmptyState title={emptyTitle(tab, isSupplier)} description={emptyDescription(tab, isSupplier)} /> : visiblePurchases.map(purchase => <PurchaseCard
          key={purchase.id} purchase={purchase} isSupplier={isSupplier} tab={tab} busy={busy === purchase.id}
          canApprove={canApprove} canReceive={canReceive} canPay={canPay} canClose={canClose} isPatron={isPatron}
          receiptDrafts={receiptDrafts} setReceiptDrafts={setReceiptDrafts} paymentDrafts={paymentDrafts} setPaymentDrafts={setPaymentDrafts}
          onTransition={transition} onReject={item => { setRejectTarget(item); setRejectReason(""); }}
          onCancelPayment={(purchase, payment) => { setPaymentCancelTarget({ purchase, payment }); setPaymentCancelReason(""); }} onClose={purchase => { setCloseTarget(purchase); setCloseReason(""); }}
          onReceive={() => void receive(purchase)} onPay={() => void pay(purchase)}
        />)}
      </div>}

      {tab === "PAYMENTS" && isSupplier && <div className="space-y-3">
        {supplierPayments.length === 0 ? <EmptyState title="Aucun paiement enregistré" description="Les paiements et soldes des commandes validées apparaîtront ici." /> : supplierPayments.map(item => <article key={item.purchaseRequestId} className={`${card} grid gap-2 sm:grid-cols-4`}>
          <div><p className="text-xs text-slate-500">Restaurant</p><p className="font-semibold">{item.buyerOrganizationName}</p><p className="text-xs text-slate-500">Demande {item.purchaseRequestId.slice(-6)}</p></div>
          <p className="text-sm">Reçu : <strong>{money(item.totalReceivedTnd)}</strong></p><p className="text-sm">Accepté : <strong>{money(item.totalAcceptedTnd)}</strong></p><p className="text-sm">Payé : <strong>{money(item.totalPaidTnd)}</strong></p><p className="text-sm">Solde : <strong>{money(item.balanceDueTnd)}</strong></p>
          {item.payments.map(payment => <p key={payment.id} className="text-xs text-slate-600 sm:col-span-4">{new Date(payment.recordedAt).toLocaleString("fr-FR")} · {METHOD[payment.method] ?? payment.method} · {money(payment.amountTnd)}{payment.cancelledAt ? ` · Annulé${payment.cancellationReason ? ` : ${payment.cancellationReason}` : ""}` : ""}</p>)}
        </article>)}
      </div>}
    </>}

    {rejectTarget && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setRejectTarget(null); }}>
      <form role="dialog" aria-modal="true" aria-labelledby="purchase-reject-title" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onSubmit={event => { event.preventDefault(); void transition(rejectTarget, "reject", rejectReason.trim()); }}>
        <h2 id="purchase-reject-title" className="text-lg font-bold">Refuser la demande</h2><p className="mt-1 text-sm text-slate-600">Le motif sera conservé et visible par l’autre organisation.</p>
        <label className="mt-4 block text-sm font-semibold">Motif obligatoire<textarea className={`${input} mt-1 min-h-24`} required maxLength={500} value={rejectReason} onChange={event => setRejectReason(event.target.value)} /></label>
        <div className="mt-5 flex flex-wrap justify-end gap-2"><button type="button" className={secondary} onClick={() => setRejectTarget(null)}>Annuler</button><button className={primary} disabled={!rejectReason.trim() || Boolean(busy)}>Confirmer le refus</button></div>
      </form>
    </div>}
    {paymentCancelTarget && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setPaymentCancelTarget(null); }}>
      <form role="dialog" aria-modal="true" aria-labelledby="payment-cancel-title" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onSubmit={event => { event.preventDefault(); void cancelPayment(); }}>
        <h2 id="payment-cancel-title" className="text-lg font-bold">Annuler le paiement</h2><p className="mt-1 text-sm text-slate-600">L’écriture restera dans l’historique et le solde sera recalculé.</p>
        <label className="mt-4 block text-sm font-semibold">Motif obligatoire<textarea className={`${input} mt-1 min-h-24`} required maxLength={500} value={paymentCancelReason} onChange={event => setPaymentCancelReason(event.target.value)} /></label>
        <div className="mt-5 flex flex-wrap justify-end gap-2"><button type="button" className={secondary} onClick={() => setPaymentCancelTarget(null)}>Retour</button><button className={primary} disabled={!paymentCancelReason.trim() || Boolean(busy)}>Confirmer l’annulation</button></div>
      </form>
    </div>}
    {closeTarget && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setCloseTarget(null); }}>
      <form role="dialog" aria-modal="true" aria-labelledby="purchase-close-title" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onSubmit={event => { event.preventDefault(); void closePurchase(); }}>
        <h2 id="purchase-close-title" className="text-lg font-bold">Clôturer la demande</h2><p className="mt-1 text-sm text-slate-600">Le reliquat non reçu sera annulé. Les quantités déjà acceptées resteront dues.</p>
        <label className="mt-4 block text-sm font-semibold">Motif obligatoire<textarea className={`${input} mt-1 min-h-24`} required maxLength={500} value={closeReason} onChange={event => setCloseReason(event.target.value)} /></label>
        <div className="mt-5 flex flex-wrap justify-end gap-2"><button type="button" className={secondary} onClick={() => setCloseTarget(null)}>Retour</button><button className={primary} disabled={!closeReason.trim() || Boolean(busy)}>Confirmer la clôture</button></div>
      </form>
    </div>}
  </section>;
}

function CartPanel({ products, quantities, total, open, setOpen, onQuantity, onSubmit, busy }: {
  products: Product[]; quantities: Record<string, number>; total: number; open: boolean; setOpen: (value: boolean) => void;
  onQuantity: (product: Product, delta: number) => void; onSubmit: () => void; busy: boolean;
}) {
  if (!products.length) return null;
  return <>
    <aside className={`${open ? "block" : "hidden"} fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 max-h-[65vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl lg:sticky lg:top-20 lg:block lg:max-h-[calc(100vh-7rem)]`} aria-label="Panier d’achat">
      <div className="flex items-start justify-between gap-3"><div><h2 className="font-bold">Votre demande</h2><p className="text-xs text-slate-600">Un seul fournisseur par demande.</p></div><button type="button" className={`${secondary} lg:hidden`} onClick={() => setOpen(false)}>Fermer</button></div>
      <div className="mt-3 space-y-3">{products.map(product => <div key={product.id} className="flex min-w-0 items-start justify-between gap-3 border-b border-slate-100 pb-3"><div className="min-w-0"><p className="break-words text-sm font-semibold">{product.name}</p><p className="text-xs text-slate-600">{money(product.priceTnd)} / {product.unit}</p></div><div className="flex shrink-0 items-center gap-2"><button type="button" className={`${secondary} min-h-8 px-2`} onClick={() => onQuantity(product, -1)} aria-label={`Retirer ${product.name}`}>−</button><span>{quantities[product.id]}</span><button type="button" className={`${secondary} min-h-8 px-2`} onClick={() => onQuantity(product, 1)} aria-label={`Ajouter ${product.name}`}>+</button></div></div>)}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3"><span className="text-sm">Total estimé</span><strong>{money(total)}</strong></div>
      <p className="mt-1 text-xs text-slate-500">Le prix demandé est conservé dans la demande.</p>
      <button type="button" className={`${primary} mt-4 w-full`} disabled={!products.length || busy} onClick={onSubmit}>{busy ? "Envoi…" : "Envoyer pour validation"}</button>
    </aside>
    {!open && <button type="button" className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 rounded-full bg-brand-700 px-4 py-3 text-sm font-bold text-white shadow-lg lg:hidden" onClick={() => setOpen(true)}>Panier · {money(total)}</button>}
  </>;
}

function PurchaseCard({ purchase, isSupplier, tab, busy, canApprove, canReceive, canPay, canClose, isPatron, receiptDrafts, setReceiptDrafts, paymentDrafts, setPaymentDrafts, onTransition, onReject, onCancelPayment, onClose, onReceive, onPay }: {
  purchase: Purchase; isSupplier: boolean; tab: string; busy: boolean; canApprove: boolean; canReceive: boolean; canPay: boolean; canClose: boolean; isPatron: boolean;
  receiptDrafts: Record<string, ReceiptDraft>; setReceiptDrafts: (value: Record<string, ReceiptDraft>) => void;
  paymentDrafts: Record<string, { amount: string; method: string }>; setPaymentDrafts: (value: Record<string, { amount: string; method: string }>) => void;
  onTransition: (purchase: Purchase, action: string, reason?: string) => Promise<void>; onReject: (purchase: Purchase) => void; onCancelPayment: (purchase: Purchase, payment: PurchasePayment) => void; onClose: (purchase: Purchase) => void; onReceive: () => void; onPay: () => void;
}) {
  const requester = isSupplier ? purchase.buyerOrganizationName : purchase.sellerOrganizationName;
  const isReceiving = !isSupplier && tab === "RECEIVE" && canReceive;
  const paymentDraft = paymentDrafts[purchase.id] ?? { amount: String(purchase.balanceDueTnd), method: "CASH" };
  return <article className={card}>
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><p className="text-xs uppercase tracking-wide text-slate-500">{isSupplier ? "Restaurant acheteur" : "Fournisseur"}</p><h2 className="break-words font-bold">{requester ?? "Organisation"}</h2><p className="text-xs text-slate-500">Demande {purchase.id.slice(-6)} · {new Date(purchase.createdAt).toLocaleDateString("fr-FR")}</p></div>
      <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{STATUS[purchase.status] ?? purchase.status}</span>
    </div>
    <div className="mt-4 divide-y divide-slate-100">{purchase.lines.map(line => <div key={line.id} className="grid min-w-0 gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0"><p className="break-words text-sm font-semibold">{line.productName}</p><p className="text-xs text-slate-600">{line.quantity} {line.unit} × {money(line.unitPriceTnd)} · reçu {line.receivedQuantity} · accepté {line.acceptedQuantity} · reliquat annulé {line.cancelledQuantity} {line.unit}</p></div><p className="text-sm font-semibold">{money(line.lineTotalTnd)}</p>
      {isReceiving && <div className="grid min-w-0 grid-cols-2 gap-2 pt-2 sm:col-span-2 sm:grid-cols-4">
        <p className="col-span-2 text-xs text-slate-600 sm:col-span-4">Restant à recevoir : <strong>{remainingPurchaseQuantity(line)} {line.unit}</strong></p>
        <label className="text-xs font-semibold">Reçu ({line.unit})<input className={`${input} mt-1`} type="number" min="0" max={remainingPurchaseQuantity(line)} step="0.001" value={receiptDrafts[`${purchase.id}:${line.id}`]?.received ?? defaultReceiptDraft(line).received} onChange={event => { const key = `${purchase.id}:${line.id}`; const old = receiptDrafts[key] ?? defaultReceiptDraft(line); const received = event.target.value; setReceiptDrafts({ ...receiptDrafts, [key]: { ...old, received, accepted: old.accepted === old.received ? received : old.accepted } }); }} /></label>
        <label className="text-xs font-semibold">Accepté ({line.unit})<input className={`${input} mt-1`} type="number" min="0" max={line.quantity} step="0.001" value={receiptDrafts[`${purchase.id}:${line.id}`]?.accepted ?? defaultReceiptDraft(line).accepted} onChange={event => { const key = `${purchase.id}:${line.id}`; const old = receiptDrafts[key] ?? defaultReceiptDraft(line); setReceiptDrafts({ ...receiptDrafts, [key]: { ...old, accepted: event.target.value } }); }} /></label>
        <label className="text-xs font-semibold">Écart<select className={`${input} mt-1`} value={receiptDrafts[`${purchase.id}:${line.id}`]?.discrepancy ?? "NONE"} onChange={event => { const key = `${purchase.id}:${line.id}`; const old = receiptDrafts[key] ?? defaultReceiptDraft(line); setReceiptDrafts({ ...receiptDrafts, [key]: { ...old, discrepancy: event.target.value } }); }}><option value="NONE">Aucun</option><option value="MISSING">Manquant</option><option value="DAMAGED">Abîmé</option><option value="NON_CONFORMING">Non conforme</option></select></label>
        <label className="text-xs font-semibold">Note d’écart<textarea className={`${input} mt-1 min-h-10`} maxLength={500} value={receiptDrafts[`${purchase.id}:${line.id}`]?.note ?? ""} onChange={event => { const key = `${purchase.id}:${line.id}`; const old = receiptDrafts[key] ?? defaultReceiptDraft(line); setReceiptDrafts({ ...receiptDrafts, [key]: { ...old, note: event.target.value } }); }} /></label>
      </div>}
    </div>)}</div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><div><p className="text-xs text-slate-600">Total demandé</p><p className="font-bold">{money(purchase.totalTnd)}</p></div><div className="text-right"><p className="text-xs text-slate-600">Reçu · accepté · payé · solde dû sur l’accepté</p><p className="text-sm font-semibold">{money(purchase.totalReceivedTnd)} · {money(purchase.totalAcceptedTnd)} · {money(purchase.totalPaidTnd)} · {money(purchase.balanceDueTnd)}</p></div></div>
    {purchase.rejectionReason && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Motif : {purchase.rejectionReason}</p>}
    {purchase.closureReason && <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">Motif de clôture : {purchase.closureReason}</p>}
    {purchase.receipts.length > 0 && <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-slate-700">Voir les réceptions ({purchase.receipts.length})</summary><div className="mt-2 space-y-2">{purchase.receipts.map(receipt => <div key={receipt.receiptId} className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600"><p>{new Date(receipt.receivedAt).toLocaleString("fr-FR")}</p>{receipt.lines.map((line, index) => <p key={`${receipt.receiptId}-${index}`}>{line.productName} · {line.quantityReceived} reçu · {line.quantityAccepted} accepté{line.discrepancy !== "NONE" ? ` · ${line.discrepancy} : ${line.note}` : ""}</p>)}</div>)}</div></details>}
    <div className="mt-4 flex min-w-0 flex-wrap gap-2">
      {!isSupplier && canApprove && purchase.status === "PENDING_APPROVAL" && <><button type="button" className={primary} disabled={busy} onClick={() => void onTransition(purchase, "approve")}>Valider et envoyer</button><button type="button" className={secondary} disabled={busy} onClick={() => onReject(purchase)}>Refuser</button><button type="button" className={secondary} disabled={busy} onClick={() => void onTransition(purchase, "cancel")}>Annuler</button></>}
      {isSupplier && purchase.status === "SENT_TO_SUPPLIER" && <><button type="button" className={primary} disabled={busy} onClick={() => void onTransition(purchase, "accept")}>Accepter</button><button type="button" className={secondary} disabled={busy} onClick={() => onReject(purchase)}>Refuser</button></>}
      {isSupplier && purchase.status === "ACCEPTED" && <button type="button" className={primary} disabled={busy} onClick={() => void onTransition(purchase, "prepare")}>Marquer en préparation</button>}
      {isSupplier && purchase.status === "PREPARING" && <button type="button" className={primary} disabled={busy} onClick={() => void onTransition(purchase, "ship")}>Marquer expédiée</button>}
      {isReceiving && <button type="button" className={primary} disabled={busy} onClick={onReceive}>Enregistrer la réception</button>}
      {canClose && ["PENDING_APPROVAL", "SENT_TO_SUPPLIER", "ACCEPTED", "PREPARING", "SHIPPED", "PARTIALLY_RECEIVED"].includes(purchase.status) && purchase.lines.some(line => remainingPurchaseQuantity(line) > 0) && <button type="button" className={secondary} disabled={busy} onClick={() => onClose(purchase)}>Clôturer la demande</button>}
      {!isSupplier && canPay && purchase.balanceDueTnd > 0 && purchase.totalAcceptedTnd > 0 && ["PARTIALLY_RECEIVED", "RECEIVED", "CLOSED"].includes(purchase.status) && <div className="flex min-w-0 flex-wrap items-end gap-2">
        <label className="text-xs font-semibold">Montant payé (DT)<input className={`${input} mt-1 w-36`} type="number" min="0.001" max={purchase.balanceDueTnd} step="0.001" value={paymentDraft.amount} onChange={event => setPaymentDrafts({ ...paymentDrafts, [purchase.id]: { ...paymentDraft, amount: event.target.value } })} /></label>
        <label className="text-xs font-semibold">Mode<select className={`${input} mt-1 w-36`} value={paymentDraft.method} onChange={event => setPaymentDrafts({ ...paymentDrafts, [purchase.id]: { ...paymentDraft, method: event.target.value } })}><option value="CASH">Espèces</option><option value="TRANSFER">Virement noté</option><option value="CHEQUE">Chèque noté</option><option value="OTHER">Autre</option></select></label>
        <button type="button" className={primary} disabled={busy} onClick={onPay}>Enregistrer le paiement</button>
      </div>}
    </div>
    {purchase.payments.length > 0 && <div className="mt-3 border-t border-slate-100 pt-3"><p className="mb-1 text-xs font-semibold text-slate-600">Paiements enregistrés</p>{purchase.payments.map(payment => <div key={payment.id} className="flex flex-wrap items-center gap-2 py-1"><p className="text-xs text-slate-600">{new Date(payment.recordedAt).toLocaleString("fr-FR")} · {METHOD[payment.method] ?? payment.method} · {money(payment.amountTnd)}{payment.cancelledAt ? ` · Annulé${payment.cancellationReason ? ` : ${payment.cancellationReason}` : ""}` : ""}</p>{isPatron && !payment.cancelledAt && <button type="button" className={`${secondary} min-h-8 px-2 py-1 text-xs`} disabled={busy} onClick={() => onCancelPayment(purchase, payment)}>Annuler ce paiement</button>}</div>)}</div>}
  </article>;
}

function emptyTitle(tab: string, supplier: boolean) {
  if (supplier) return tab === "PAYMENTS" ? "Aucun paiement enregistré" : "Aucune commande reçue";
  if (tab === "RECEIVE") return "Rien à réceptionner";
  if (tab === "HISTORY") return "Aucun achat dans l’historique";
  return "Aucune demande d’achat";
}

function emptyDescription(tab: string, supplier: boolean) {
  if (supplier) return tab === "PAYMENTS" ? "Les montants payés et soldes apparaîtront ici." : "Les demandes validées par les restaurants apparaîtront ici.";
  if (tab === "RECEIVE") return "Quand un fournisseur expédiera une commande, vous pourrez enregistrer les quantités et les écarts ici.";
  if (tab === "HISTORY") return "Les demandes terminées, refusées ou annulées apparaîtront ici.";
  return "Ouvrez le catalogue, choisissez un fournisseur et envoyez une demande pour validation.";
}
