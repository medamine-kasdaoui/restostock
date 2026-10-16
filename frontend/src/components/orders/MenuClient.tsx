"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { api } from "@/lib/api-client";

type MenuItem = { id: string; name: string; category: string; description: string; price: number; available: boolean; extras: { id: string; label: string; price: number }[]; removals: string[] };
type CartLine = { dishId: string; quantity: number; extraIds: string[]; removals: string[]; notes: string };
type MenuResponse = { restaurant: { name: string; address: string | null; phone: string | null }; currency: string; categories: string[]; items: MenuItem[]; simulated: boolean };
const EMPTY_MENU: MenuItem[] = [];
const money = (amount: number) => new Intl.NumberFormat("fr-TN", { style: "currency", currency: "TND", minimumFractionDigits: 3 }).format(amount);
const channels = [
  { id: "PICKUP", label: "À emporter" }, { id: "TABLE", label: "Sur place" },
  { id: "COUNTER", label: "Au comptoir" }, { id: "DELIVERY", label: "Livraison" },
] as const;

export function MenuClient({ slug }: { slug: string }) {
  const router = useRouter();
  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [cart, setCart] = useState<Record<string, CartLine>>({});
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
    api<MenuResponse>(`/public/menus/${encodeURIComponent(slug)}`).then(data => { if (active) setMenu(data); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger le menu."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug]);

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
    setSending(true);
    try {
      const result = await api<{ order: { trackingToken: string }; trackingUrl: string }>(`/public/menus/${encodeURIComponent(slug)}/orders`, {
        method: "POST",
        body: {
          idempotencyKey: createIdempotencyKey(), channel, customerName, customerPhone, tableLabel,
          delivery: channel === "DELIVERY" ? { address } : undefined,
          items: lines.map(line => ({ dishId: line.dishId, quantity: line.quantity, extraIds: line.extraIds, removals: line.removals, notes: line.notes })),
        },
      });
      router.push(result.trackingUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "La commande n’a pas pu être envoyée.");
    } finally { setSending(false); }
  }

  if (loading) return <main className="mx-auto max-w-5xl p-6"><p className="text-slate-600">Chargement du menu…</p></main>;
  if (!menu) return <main className="mx-auto max-w-3xl p-6"><h1 className="text-2xl font-bold">Menu indisponible</h1><p className="mt-2 text-slate-600">{error || "Ce restaurant n’existe pas ou n’est pas actif."}</p></main>;

  return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
    <header className="mb-8 rounded-3xl bg-brand-800 px-6 py-8 text-white sm:px-9">
      <p className="text-sm font-semibold uppercase tracking-[.18em] text-brand-100">RestoStock · Commande en ligne</p>
      <h1 className="mt-3 text-3xl font-bold sm:text-4xl">{menu.restaurant.name}</h1>
      <p className="mt-2 text-brand-50">Choisissez vos plats et suivez votre commande depuis votre téléphone.</p>
      {menu.restaurant.address && <p className="mt-3 text-sm text-brand-100">{menu.restaurant.address}</p>}
    </header>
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
          <button disabled={sending || lines.length === 0} className="w-full rounded-xl bg-brand-700 px-4 py-3 font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50">{sending ? "Envoi…" : "Confirmer la commande"}</button>
        </form>
      </aside>
    </div>
  </main>;
}

function totalForLine(line: CartLine, items: MenuItem[]) {
  const dish = items.find(item => item.id === line.dishId);
  return dish ? (dish.price + line.extraIds.reduce((sum, id) => sum + (dish.extras.find(extra => extra.id === id)?.price ?? 0), 0)) * line.quantity : 0;
}

function createIdempotencyKey() {
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
}
