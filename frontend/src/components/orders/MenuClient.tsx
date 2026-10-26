"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { api, ApiError } from "@/lib/api-client";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { OfflineSyncRuntime } from "@/components/pwa/OfflineSyncRuntime";
import { clearPublicMenuOrderKey, getPublicMenuOfflineScope, getPublicMenuOrderKey, listMutations, OFFLINE_QUEUE_EVENT, type OfflineScope } from "@/lib/offline-outbox";

type MenuItem = { id: string; name: string; category: string; description: string; price: number; available: boolean; extras: { id: string; label: string; price: number }[]; removals: string[] };
type CartLine = { dishId: string; quantity: number; extraIds: string[]; removals: string[]; notes: string };
type MenuResponse = { restaurant: { name: string; address: string | null; phone: string | null }; currency: string; categories: string[]; items: MenuItem[]; simulated: boolean };
const EMPTY_MENU: MenuItem[] = [];
const money = (amount: number) => new Intl.NumberFormat("fr-TN", { style: "currency", currency: "TND", minimumFractionDigits: 3 }).format(amount);
const channels = [
  { id: "PICKUP", label: "À emporter" }, { id: "TABLE", label: "Sur place" },
  { id: "COUNTER", label: "Au comptoir" }, { id: "DELIVERY", label: "Livraison" },
] as const;

const menuCacheKey = (slug: string) => `restostock:public-menu:${slug}`;
const cartCacheKey = (slug: string) => `restostock:public-cart:${slug}`;

function readCart(value: string | null): Record<string, CartLine> {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).flatMap(([id, raw]) => {
      if (!raw || typeof raw !== "object") return [];
      const line = raw as Partial<CartLine>;
      if (line.dishId !== id || !Number.isInteger(line.quantity) || (line.quantity ?? 0) < 0) return [];
      return [[id, {
        dishId: id,
        quantity: line.quantity ?? 0,
        extraIds: Array.isArray(line.extraIds) ? line.extraIds.filter((item): item is string => typeof item === "string") : [],
        removals: Array.isArray(line.removals) ? line.removals.filter((item): item is string => typeof item === "string") : [],
        notes: "",
      } satisfies CartLine]];
    }));
  } catch {
    return {};
  }
}
export function MenuClient({ slug }: { slug: string }) {
  const router = useRouter();
  const online = useOnlineStatus();
  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [cartSlug, setCartSlug] = useState<string | null>(null);
  const [publicScope, setPublicScope] = useState<OfflineScope | null>(null);
  const [publicScopeReady, setPublicScopeReady] = useState(false);
  const [offlineOrderQueued, setOfflineOrderQueued] = useState(false);
  const [channel, setChannel] = useState<string>("PICKUP");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [tableLabel, setTableLabel] = useState("");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadMenu() {
      // Décale la lecture du stockage au cycle suivant pour synchroniser le state
      // React avec l'API de stockage sans déclencher de rendu en cascade.
      await Promise.resolve();
      const cachedMenuKey = menuCacheKey(slug);
      const cachedCartKey = cartCacheKey(slug);
      let hasCachedMenu = false;
      try {
        const rawMenu = localStorage.getItem(cachedMenuKey);
        if (rawMenu) {
          const cachedMenu = JSON.parse(rawMenu) as MenuResponse;
          if (cachedMenu && Array.isArray(cachedMenu.items) && Array.isArray(cachedMenu.categories)) {
            hasCachedMenu = true;
            if (active) {
              setMenu(cachedMenu);
              setLoading(false);
            }
          }
        }
        if (active) {
          setCart(readCart(localStorage.getItem(cachedCartKey)));
          setCartSlug(slug);
        }
      } catch {
        // Le menu reste utilisable via le Service Worker même si le stockage local est indisponible.
      }
      try {
        const data = await api<MenuResponse>(`/public/menus/${encodeURIComponent(slug)}`);
        if (!active) return;
        setMenu(data);
        setError("");
        try { localStorage.setItem(cachedMenuKey, JSON.stringify(data)); } catch { /* quota ou stockage désactivé */ }
      } catch (reason) {
        if (active && !hasCachedMenu) setError(reason instanceof Error ? reason.message : "Impossible de charger le menu.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadMenu();
    return () => { active = false; };
  }, [slug, online]);

  useEffect(() => {
    if (cartSlug !== slug) return;
    try { localStorage.setItem(cartCacheKey(slug), JSON.stringify(cart)); } catch { /* quota ou stockage désactivé */ }
  }, [cart, cartSlug, slug]);

  useEffect(() => {
    let active = true;
    void (async () => {
      await Promise.resolve();
      try {
        const scope = getPublicMenuOfflineScope(slug);
        const queued = await listMutations(scope);
        if (active) {
          setPublicScope(scope);
          setOfflineOrderQueued(queued.some(item => item.path === `/public/menus/${encodeURIComponent(slug)}/orders`));
          setPublicScopeReady(true);
        }
      } catch {
        if (active) setPublicScopeReady(true);
      }
    })();
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    if (!publicScope) return;
    const refreshQueuedOrder = async () => {
      try {
        const queued = await listMutations(publicScope);
        setOfflineOrderQueued(queued.some(item => item.path === `/public/menus/${encodeURIComponent(slug)}/orders`));
      } catch { /* le panier reste affiché si IndexedDB est momentanément indisponible */ }
    };
    window.addEventListener(OFFLINE_QUEUE_EVENT, refreshQueuedOrder);
    return () => window.removeEventListener(OFFLINE_QUEUE_EVENT, refreshQueuedOrder);
  }, [publicScope, slug]);

  useEffect(() => {
    if (!online) return;
    const key = `restostock:public-tracking:${slug}`;
    const trackingUrl = sessionStorage.getItem(key);
    if (trackingUrl) {
      sessionStorage.removeItem(key);
      router.replace(trackingUrl);
    }
  }, [online, router, slug]);

  useEffect(() => {
    if (!online || !("serviceWorker" in navigator)) return;
    let active = true;
    void navigator.serviceWorker.ready.then(registration => {
      if (active) registration.active?.postMessage({ type: "CACHE_PUBLIC_MENU_PAGE", path: `/m/${encodeURIComponent(slug)}` });
    }).catch(() => {});
    return () => { active = false; };
  }, [online, slug]);

  const items = menu?.items ?? EMPTY_MENU;
  const lines = Object.values(cart).filter(line => line.quantity > 0);
  const total = lines.reduce((sum, line) => {
    const dish = items.find(item => item.id === line.dishId);
    if (!dish) return sum;
    return sum + (dish.price + line.extraIds.reduce((n, extraId) => n + (dish.extras.find(extra => extra.id === extraId)?.price ?? 0), 0)) * line.quantity;
  }, 0);
  const changeLine = (item: MenuItem, patch: Partial<CartLine>) => setCart(current => {
    const existing = current[item.id] ?? { dishId: item.id, quantity: 0, extraIds: [], removals: [], notes: "" };
    const next = { ...existing, ...patch };
    return { ...current, [item.id]: next };
  });

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!lines.length) { setError("Ajoutez au moins un plat au panier."); return; }
    if (offlineOrderQueued) { setError("Une commande est déjà en attente pour ce menu. Elle sera envoyée une seule fois au retour du réseau."); return; }
    if (!publicScope) { setError("Le stockage local n’est pas disponible pour préparer cette commande hors ligne."); return; }
    const orderKey = getPublicMenuOrderKey(slug);
    setSending(true);
    try {
      const result = await api<{ order: { trackingToken: string }; trackingUrl: string }>(`/public/menus/${encodeURIComponent(slug)}/orders`, {
        method: "POST",
        body: {
          idempotencyKey: orderKey, channel, customerName, customerPhone, tableLabel,
          delivery: channel === "DELIVERY" ? { address } : undefined,
          items: lines.map(line => ({ dishId: line.dishId, quantity: line.quantity, extraIds: line.extraIds, removals: line.removals, notes: line.notes })),
        },
        offlineScope: publicScope,
      });
      clearPublicMenuOrderKey(slug, orderKey);
      setCart({});
      try { localStorage.removeItem(cartCacheKey(slug)); } catch { /* stockage désactivé */ }
      router.push(result.trackingUrl);
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === "QUEUED_OFFLINE") {
        setOfflineOrderQueued(true);
        setCart({});
        try { localStorage.removeItem(cartCacheKey(slug)); } catch { /* stockage désactivé */ }
        setError("Commande conservée sur cet appareil. Le restaurant ne l’a pas encore reçue ; elle sera transmise à la reconnexion. Vos coordonnées restent locales jusque-là.");
      } else {
        clearPublicMenuOrderKey(slug, orderKey);
        setError(reason instanceof Error ? reason.message : "La commande n’a pas pu être envoyée.");
      }
    } finally { setSending(false); }
  }

  if (loading) return <main className="mx-auto max-w-5xl p-6"><p className="text-slate-600">Chargement du menu…</p></main>;
  if (!menu) return <main className="mx-auto max-w-3xl p-6"><h1 className="text-2xl font-bold">Menu indisponible</h1><p className="mt-2 text-slate-600">{error || "Ce restaurant n’existe pas ou n’est pas actif."}</p></main>;

  return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
    {publicScope && <OfflineSyncRuntime scope={publicScope} persistScope={false} />}
    <header className="mb-8 rounded-3xl bg-brand-800 px-6 py-8 text-white sm:px-9">
      <p className="text-sm font-semibold uppercase tracking-[.18em] text-brand-100">RestoStock · Commande en ligne</p>
      <h1 className="mt-3 text-3xl font-bold sm:text-4xl">{menu.restaurant.name}</h1>
      <p className="mt-2 text-brand-50">Choisissez vos plats et suivez votre commande depuis votre téléphone.</p>
      {menu.restaurant.address && <p className="mt-3 text-sm text-brand-100">{menu.restaurant.address}</p>}
    </header>
    {!online && <p role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">Mode hors ligne : ce menu et votre panier restent disponibles. Vous pouvez confirmer une commande ; elle ne sera reçue par le restaurant qu&apos;après reconnexion.</p>}
    {menu.simulated && <p className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Menu de démonstration. Les disponibilités et les prix seront raccordés au module Menu/Stock.</p>}
    {error && <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <section aria-label="Menu du restaurant" className="space-y-8">
        {menu.categories.map(category => <div key={category}>
          <h2 className="mb-3 text-xl font-bold">{category}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {items.filter(item => item.category === category).map(item => {
              const line = cart[item.id] ?? { dishId: item.id, quantity: 0, extraIds: [], removals: [], notes: "" };
              return <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{item.name}</h3><p className="mt-1 text-sm text-slate-600">{item.description}</p></div><strong className="whitespace-nowrap text-brand-800">{money(item.price)}</strong></div>
                {item.extras.length > 0 && <fieldset className="mt-4 space-y-2"><legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Suppléments</legend>{item.extras.map(extra => <label key={extra.id} className="flex items-center justify-between gap-2 text-sm"><span>{extra.label} <span className="text-slate-500">(+{money(extra.price)})</span></span><input type="checkbox" checked={line.extraIds.includes(extra.id)} onChange={event => changeLine(item, { extraIds: event.target.checked ? [...line.extraIds, extra.id] : line.extraIds.filter(id => id !== extra.id) })} /></label>)}</fieldset>}
                {item.removals.length > 0 && <fieldset className="mt-3 space-y-2"><legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Sans ingrédient</legend>{item.removals.map(removal => <label key={removal} className="flex items-center justify-between gap-2 text-sm"><span>Sans {removal.toLowerCase()}</span><input type="checkbox" checked={line.removals.includes(removal)} onChange={event => changeLine(item, { removals: event.target.checked ? [...line.removals, removal] : line.removals.filter(value => value !== removal) })} /></label>)}</fieldset>}
                <div className="mt-4 flex items-center justify-between"><span className="text-sm text-slate-600">Quantité</span><div className="flex items-center gap-3"><button type="button" aria-label={`Retirer ${item.name}`} className="h-9 w-9 rounded-full border border-slate-300 font-bold" onClick={() => changeLine(item, { quantity: Math.max(0, line.quantity - 1) })}>−</button><span className="min-w-5 text-center font-semibold">{line.quantity}</span><button type="button" aria-label={`Ajouter ${item.name}`} className="h-9 w-9 rounded-full bg-brand-700 font-bold text-white" onClick={() => changeLine(item, { quantity: line.quantity + 1 })}>+</button></div></div>
              </article>;
            })}
          </div>
        </div>)}
      </section>
      <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-6">
        <h2 className="text-xl font-bold">Votre commande</h2>
        {lines.length === 0 ? <p className="mt-3 text-sm text-slate-500">Votre panier est vide.</p> : <ul className="mt-4 divide-y divide-slate-100">{lines.map(line => <li key={line.dishId} className="flex justify-between gap-3 py-3 text-sm"><span>{line.quantity} × {items.find(item => item.id === line.dishId)?.name}</span><strong>{money(totalForLine(line, items))}</strong></li>)}</ul>}
        <form onSubmit={submitOrder} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <label className="block text-sm font-medium">Mode de commande<select value={channel} onChange={event => setChannel(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">{channels.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
          {channel === "TABLE" && <label className="block text-sm font-medium">Numéro de table<input required value={tableLabel} onChange={event => setTableLabel(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="Ex. 4" /></label>}
          <label className="block text-sm font-medium">Votre nom<input value={customerName} onChange={event => setCustomerName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" maxLength={120} /></label>
          {(channel === "DELIVERY" || channel === "PICKUP") && <label className="block text-sm font-medium">Téléphone{channel === "DELIVERY" && " *"}<input required={channel === "DELIVERY"} value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" maxLength={30} /></label>}
          {channel === "DELIVERY" && <label className="block text-sm font-medium">Adresse de livraison *<textarea required value={address} onChange={event => setAddress(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" rows={2} maxLength={300} /></label>}
          <div className="flex justify-between border-t border-slate-100 pt-3 text-lg font-bold"><span>Sous-total</span><span>{money(total)}</span></div>
          <p className="text-xs text-slate-500">Paiement en espèces au restaurant ou au livreur. Les frais de livraison sont confirmés par le restaurant.</p>
          <button disabled={sending || lines.length === 0 || !publicScopeReady || offlineOrderQueued} className="w-full rounded-xl bg-brand-700 px-4 py-3 font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50">{sending ? "Envoi…" : offlineOrderQueued ? "Commande en attente de connexion" : !online ? "Enregistrer la commande hors ligne" : "Confirmer la commande"}</button>
        </form>
      </aside>
    </div>
  </main>;
}

function totalForLine(line: CartLine, items: MenuItem[]) {
  const dish = items.find(item => item.id === line.dishId);
  return dish ? (dish.price + line.extraIds.reduce((sum, id) => sum + (dish.extras.find(extra => extra.id === id)?.price ?? 0), 0)) * line.quantity : 0;
}
