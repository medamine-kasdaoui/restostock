"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { api, ApiError } from "@/lib/api-client";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { OfflineSyncRuntime } from "@/components/pwa/OfflineSyncRuntime";
import { clearPublicMenuOrderKey, getPublicMenuOfflineScope, getPublicMenuOrderKey, listMutations, OFFLINE_QUEUE_EVENT, type OfflineScope } from "@/lib/offline-outbox";
import { Dish3DViewer } from "@/components/orders/Dish3DViewer";
import type { ClientProfile, MeResponse } from "@/lib/types";

type MenuItem = { id: string; name: string; category: string; description: string; price: number; available: boolean; imageUrl?: string | null; model3dUrl?: string | null; extras: { id: string; label: string; price: number }[]; removals: string[] };
type CartLine = { dishId: string; quantity: number; extraIds: string[]; removals: string[]; notes: string };
type MenuResponse = { restaurant: { name: string; address: string | null; phone: string | null }; currency: string; categories: string[]; items: MenuItem[]; simulated: boolean };
type PaymentChoice = "CASH_ON_DELIVERY" | "ONLINE";
type CheckoutResult = { order: { trackingToken: string }; trackingUrl: string; payment?: { payUrl: string | null } };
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
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>("CASH_ON_DELIVERY");
  const [openModelId, setOpenModelId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [tableLabel, setTableLabel] = useState("");
  const [address, setAddress] = useState("");
  const [profile, setProfile] = useState<ClientProfile | null>(null);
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

  // Une commande peut rester accessible sans compte. Si le client est connecté,
  // on relit ses coordonnées enregistrées plutôt que de les lui faire ressaisir.
  // Les appels directs évitent une redirection vers la connexion pour les visiteurs anonymes.
  useEffect(() => {
    let active = true;
    async function loadSavedDetails() {
      try {
        const meResponse = await fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" });
        if (!meResponse.ok) return;
        const me = await meResponse.json() as MeResponse;
        if (me.user.accountType !== "CLIENT") return;

        const profileResponse = await fetch("/api/client/profile", { credentials: "same-origin", cache: "no-store" });
        if (!profileResponse.ok) return;
        const saved = await profileResponse.json() as ClientProfile;
        if (!active) return;
        setProfile(saved);
        setCustomerName((current) => current.trim() || `${saved.firstName} ${saved.lastName}`.trim());
        setCustomerPhone((current) => current.trim() || saved.phone || "");
        setAddress((current) => current.trim() || saved.address || "");
      } catch {
        // Le menu et la commande restent disponibles si le profil est indisponible.
      }
    }
    void loadSavedDetails();
    return () => { active = false; };
  }, [slug]);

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
    if (paymentChoice === "ONLINE" && !profile) { setError("Connectez-vous avec un compte client pour payer en ligne."); return; }
    if (paymentChoice === "ONLINE" && !online) { setError("Le paiement en ligne nécessite une connexion internet."); return; }
    const orderKey = getPublicMenuOrderKey(slug);
    setSending(true);
    try {
      const result = await api<CheckoutResult>(`/public/menus/${encodeURIComponent(slug)}/orders`, {
        method: "POST",
        body: {
          idempotencyKey: orderKey, channel, customerName, customerPhone, tableLabel,
          delivery: channel === "DELIVERY" ? { address } : undefined,
          paymentChoice,
          items: lines.map(line => ({ dishId: line.dishId, quantity: line.quantity, extraIds: line.extraIds, removals: line.removals, notes: line.notes })),
        },
        offlineScope: publicScope,
      });
      clearPublicMenuOrderKey(slug, orderKey);
      setCart({});
      try { localStorage.removeItem(cartCacheKey(slug)); } catch { /* stockage désactivé */ }
      if (result.payment?.payUrl) {
        // La passerelle est la seule page qui recueille les données de paiement.
        window.location.assign(result.payment.payUrl);
        return;
      }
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

  return <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8">
    {publicScope && <OfflineSyncRuntime scope={publicScope} persistScope={false} />}
    <button
      type="button"
      onClick={() => window.history.length > 1 ? router.back() : router.push(profile ? "/client" : "/")}
      className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900"
    >
      <span aria-hidden="true">←</span> Retour
    </button>

    <header className="mb-6 rounded-3xl bg-brand-800 px-6 py-7 text-white shadow-sm sm:px-9 sm:py-8">
      <p className="text-xs font-semibold uppercase tracking-[.18em] text-brand-100 sm:text-sm">RestoStock · Commande en ligne</p>
      <h1 className="mt-3 text-3xl font-bold sm:text-4xl">{menu.restaurant.name}</h1>
      <p className="mt-2 max-w-2xl text-brand-50">Composez votre commande, choisissez le paiement qui vous convient et suivez-la depuis votre téléphone.</p>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-brand-100">
        {menu.restaurant.address && <span>⌖ {menu.restaurant.address}</span>}
        {menu.restaurant.phone && <span>☎ {menu.restaurant.phone}</span>}
      </div>
    </header>

    {!online && <p role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">Mode hors ligne : ce menu et votre panier restent disponibles. Une commande en espèces peut être conservée puis envoyée dès la reconnexion.</p>}
    {menu.simulated && <p className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Menu de démonstration. Les disponibilités et les prix seront raccordés au module Menu/Stock.</p>}
    {error && <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_390px]">
      <section aria-label="Menu du restaurant" className="space-y-8">
        {menu.categories.map(category => <div key={category}>
          <h2 className="mb-3 text-xl font-bold text-slate-900">{category}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {items.filter(item => item.category === category).map(item => {
              const line = cart[item.id] ?? { dishId: item.id, quantity: 0, extraIds: [], removals: [], notes: "" };
              return <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
                {!item.available && <p className="mb-3 inline-flex rounded-full bg-slate-200 px-3 py-1 text-xs font-bold uppercase tracking-wide text-slate-700">{menu.simulated ? "Indisponible · menu de démonstration" : "Indisponible · stock insuffisant"}</p>}
                {item.imageUrl && <div className="relative mb-4 aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-slate-50"><Image src={item.imageUrl} alt={item.name} fill sizes="(max-width: 640px) 100vw, 50vw" unoptimized className="object-cover" /></div>}
                {item.model3dUrl && <div className="mb-4"><button type="button" aria-expanded={openModelId === item.id} onClick={() => setOpenModelId((current) => current === item.id ? "" : item.id)} className="min-h-11 rounded-lg border border-brand-200 bg-brand-50 px-4 text-sm font-semibold text-brand-800 hover:bg-brand-100">{openModelId === item.id ? "Masquer la vue 3D" : "Explorer le plat en 3D · AR"}</button>{openModelId === item.id && <div className="mt-3"><Dish3DViewer modelUrl={item.model3dUrl} name={item.name} poster={item.imageUrl} /></div>}</div>}
                <div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold text-slate-900">{item.name}</h3><p className="mt-1 text-sm text-slate-600">{item.description}</p></div><strong className="whitespace-nowrap text-brand-800">{money(item.price)}</strong></div>
                {item.extras.length > 0 && <fieldset className="mt-4 space-y-2"><legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Suppléments</legend>{item.extras.map(extra => <label key={extra.id} className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-0.5 text-sm hover:bg-slate-50"><span>{extra.label} <span className="text-slate-500">(+{money(extra.price)})</span></span><input type="checkbox" checked={line.extraIds.includes(extra.id)} onChange={event => changeLine(item, { extraIds: event.target.checked ? [...line.extraIds, extra.id] : line.extraIds.filter(id => id !== extra.id) })} /></label>)}</fieldset>}
                {item.removals.length > 0 && <fieldset className="mt-3 space-y-2"><legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Sans ingrédient</legend>{item.removals.map(removal => <label key={removal} className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-0.5 text-sm hover:bg-slate-50"><span>Sans {removal.toLowerCase()}</span><input type="checkbox" checked={line.removals.includes(removal)} onChange={event => changeLine(item, { removals: event.target.checked ? [...line.removals, removal] : line.removals.filter(value => value !== removal) })} /></label>)}</fieldset>}
                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4"><span className="text-sm text-slate-600">Quantité</span><div className="flex items-center gap-3"><button type="button" aria-label={`Retirer ${item.name}`} className="h-10 w-10 rounded-full border border-slate-300 text-lg font-bold text-slate-700 hover:bg-slate-50" onClick={() => changeLine(item, { quantity: Math.max(0, line.quantity - 1) })}>−</button><span className="min-w-5 text-center font-semibold">{line.quantity}</span><button type="button" aria-label={`Ajouter ${item.name}`} className="h-10 w-10 rounded-full bg-brand-700 text-lg font-bold text-white hover:bg-brand-800" onClick={() => changeLine(item, { quantity: line.quantity + 1 })}>+</button></div></div>
              </article>;
            })}
          </div>
        </div>)}
      </section>

      <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-lg lg:sticky lg:top-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-bold text-slate-900">Votre commande</h2>
          {lines.length > 0 && <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-800">{lines.reduce((sum, line) => sum + line.quantity, 0)} article(s)</span>}
        </div>
        {lines.length === 0 ? <p className="mt-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Votre panier est vide. Ajoutez un plat pour continuer.</p> : <ul className="mt-4 divide-y divide-slate-100">{lines.map(line => <li key={line.dishId} className="flex justify-between gap-3 py-3 text-sm"><span>{line.quantity} × {items.find(item => item.id === line.dishId)?.name}</span><strong className="whitespace-nowrap text-slate-900">{money(totalForLine(line, items))}</strong></li>)}</ul>}

        <form onSubmit={submitOrder} className="mt-5 space-y-5 border-t border-slate-100 pt-5">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-slate-900">Comment souhaitez-vous commander ?</legend>
            <div className="grid grid-cols-2 gap-2">
              {channels.map(option => <button key={option.id} type="button" onClick={() => setChannel(option.id)} aria-pressed={channel === option.id} className={`min-h-12 rounded-xl border px-2 text-sm font-semibold transition-colors ${channel === option.id ? "border-brand-700 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-700 hover:border-brand-300 hover:bg-slate-50"}`}>{option.label}</button>)}
            </div>
          </fieldset>

          {channel === "TABLE" && <label className="block text-sm font-medium text-slate-800">Numéro de table<input required value={tableLabel} onChange={event => setTableLabel(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3" placeholder="Ex. 4" /></label>}

          {(channel === "DELIVERY" || channel === "PICKUP") && <section className="space-y-3 rounded-xl bg-slate-50 p-3.5" aria-labelledby="details-title">
            <div className="flex items-start justify-between gap-3"><div><h3 id="details-title" className="text-sm font-semibold text-slate-900">Vos coordonnées</h3><p className="mt-0.5 text-xs text-slate-600">{profile ? "Pré-remplies depuis votre compte. Modifiez-les pour cette commande si besoin." : "Indiquez vos coordonnées pour cette commande."}</p></div>{profile && <Link href="/client/compte" className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">Mon compte</Link>}</div>
            <label className="block text-sm font-medium text-slate-800">Votre nom{channel === "DELIVERY" && <span className="text-red-700"> *</span>}<input required={channel === "DELIVERY"} value={customerName} onChange={event => setCustomerName(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3" autoComplete="name" maxLength={120} /></label>
            <label className="block text-sm font-medium text-slate-800">Téléphone{channel === "DELIVERY" && <span className="text-red-700"> *</span>}<input required={channel === "DELIVERY"} value={customerPhone} onChange={event => setCustomerPhone(event.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3" autoComplete="tel" inputMode="tel" maxLength={30} /></label>
            {channel === "DELIVERY" && <label className="block text-sm font-medium text-slate-800">Adresse de livraison <span className="text-red-700">*</span><textarea required value={address} onChange={event => setAddress(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" autoComplete="street-address" rows={3} maxLength={300} /></label>}
          </section>}

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-slate-900">Mode de paiement</legend>
            <div className="grid gap-2">
              <button type="button" onClick={() => setPaymentChoice("CASH_ON_DELIVERY")} aria-pressed={paymentChoice === "CASH_ON_DELIVERY"} className={`rounded-xl border p-3 text-left transition-colors ${paymentChoice === "CASH_ON_DELIVERY" ? "border-brand-700 bg-brand-50" : "border-slate-200 hover:border-brand-300"}`}><span className="block text-sm font-semibold text-slate-900">Espèces à la livraison / au retrait</span><span className="mt-0.5 block text-xs text-slate-600">Vous réglerez le livreur ou le restaurant.</span></button>
              <button type="button" onClick={() => setPaymentChoice("ONLINE")} aria-pressed={paymentChoice === "ONLINE"} className={`rounded-xl border p-3 text-left transition-colors ${paymentChoice === "ONLINE" ? "border-brand-700 bg-brand-50" : "border-slate-200 hover:border-brand-300"}`}><span className="block text-sm font-semibold text-slate-900">Paiement en ligne</span><span className="mt-0.5 block text-xs text-slate-600">Paiement sécurisé sur la page de la passerelle.</span></button>
            </div>
            {paymentChoice === "ONLINE" && !profile && <p className="mt-2 text-xs text-amber-800">Le paiement en ligne nécessite un compte client. <Link href={`/client/connexion?next=${encodeURIComponent(`/m/${slug}`)}`} className="font-semibold underline">Se connecter</Link></p>}
          </fieldset>

          <div className="space-y-2 border-t border-slate-200 pt-4">
            <div className="flex justify-between text-sm"><span className="text-slate-600">Sous-total</span><span className="font-semibold text-slate-900">{money(total)}</span></div>
            {channel === "DELIVERY" && <p className="text-xs text-slate-500">Les frais de livraison exacts sont ajoutés et confirmés par le restaurant.</p>}
            <div className="flex justify-between gap-3 text-lg font-bold text-slate-900"><span>{channel === "DELIVERY" ? "Total hors livraison" : "Total à payer"}</span><span className="whitespace-nowrap">{money(total)}</span></div>
          </div>
          <button disabled={sending || lines.length === 0 || !publicScopeReady || offlineOrderQueued || (paymentChoice === "ONLINE" && !online)} className="w-full rounded-xl bg-brand-700 px-4 py-3 font-semibold text-white shadow-sm hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50">{sending ? paymentChoice === "ONLINE" ? "Ouverture du paiement…" : "Envoi…" : offlineOrderQueued ? "Commande en attente de connexion" : !online ? "Enregistrer la commande hors ligne" : paymentChoice === "ONLINE" ? "Continuer vers le paiement" : "Confirmer la commande"}</button>
        </form>
      </aside>
    </div>
  </main>;
}

function totalForLine(line: CartLine, items: MenuItem[]) {
  const dish = items.find(item => item.id === line.dishId);
  return dish ? (dish.price + line.extraIds.reduce((sum, id) => sum + (dish.extras.find(extra => extra.id === id)?.price ?? 0), 0)) * line.quantity : 0;
}
