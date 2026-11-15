"use client";
import { useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import type { CalendarItem, PaymentCalendar, PaymentStatus } from "@/lib/payment-calendar";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const WEEKDAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const STATUS: Record<PaymentStatus, { label: string; chip: string; dot: string }> = {
  OVERDUE: { label: "En retard", chip: "bg-rose-50 text-rose-800 ring-rose-200", dot: "bg-rose-500" },
  TODAY: { label: "Aujourd’hui", chip: "bg-orange-50 text-orange-800 ring-orange-200", dot: "bg-orange-500" },
  SOON: { label: "Sous 7 jours", chip: "bg-amber-50 text-amber-900 ring-amber-200", dot: "bg-amber-400" },
  UPCOMING: { label: "À venir", chip: "bg-sky-50 text-sky-800 ring-sky-200", dot: "bg-sky-400" },
  PAID: { label: "Payée", chip: "bg-emerald-50 text-emerald-800 ring-emerald-200", dot: "bg-emerald-500" },
};
const field = "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm";

/** Dates YYYY-MM-DD formatees a la main : meme texte cote serveur et navigateur. */
const SHORT_MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const dayLabel = (day: string) => `${Number(day.slice(8, 10))} ${SHORT_MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
const monthKey = (day: string) => day.slice(0, 7);
function shiftMonth(month: string, delta: number) {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}
/** Cases du mois, du lundi precedant le 1er au dimanche suivant le dernier jour. */
function monthGrid(month: string) {
  const first = new Date(month + "-01T00:00:00Z");
  const offset = (first.getUTCDay() + 6) % 7;
  const start = first.getTime() - offset * 86_400_000;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = Math.ceil((offset + days) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
}

export function PaymentCalendarView({ initial }: { initial: PaymentCalendar }) {
  const [data, setData] = useState(initial);
  const [month, setMonth] = useState(monthKey(initial.today));
  const [selected, setSelected] = useState<string | null>(null);
  const [kind, setKind] = useState<"ALL" | "SUPPLIER" | "EXPENSE">("ALL");
  const [showPaid, setShowPaid] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const money = (v: number) => new Intl.NumberFormat("fr-TN", { style: "currency", currency: data.currency, minimumFractionDigits: data.decimals }).format(v / 10 ** data.decimals);
  const visible = useMemo(() => data.items.filter(i => (kind === "ALL" || i.kind === kind) && (showPaid || i.remaining > 0)), [data.items, kind, showPaid]);
  const byDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const i of visible) map.set(i.due, [...(map.get(i.due) ?? []), i]);
    return map;
  }, [visible]);
  const list = selected ? byDay.get(selected) ?? [] : visible.filter(i => i.remaining > 0 || monthKey(i.due) === month);
  const t = data.totals;
  const short = data.cash !== null && t.next7 > data.cash;

  async function refresh() {
    setData(await api<PaymentCalendar>("/finance/calendar"));
  }
  async function run(id: string, fn: () => Promise<void>, done: string) {
    setBusy(id); setError(""); setNotice("");
    try { await fn(); await refresh(); setNotice(done); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  }
  const saveDue = (item: CalendarItem, dueDate: string) => run(item.id, async () => {
    await api(`/finance/entries/${item.id}/due-date`, { method: "PATCH", body: { dueDate: dueDate || null } });
  }, dueDate ? `Échéance de ${item.reference} fixée au ${dayLabel(dueDate)}.` : `Échéance de ${item.reference} remise en estimation.`);
  const pay = (item: CalendarItem, amount: string, method: string) => run(item.id, async () => {
    await api(`/finance/entries/${item.id}/payments`, { method: "POST", body: { amount, method, idempotencyKey: crypto.randomUUID() } });
  }, `Règlement enregistré pour ${item.reference}.`);

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi tone="rose" label="En retard" value={money(t.overdue)} hint={`${t.overdueCount} facture${t.overdueCount > 1 ? "s" : ""} à régler au plus vite`} />
        <Kpi tone="amber" label="7 prochains jours" value={money(t.next7)} hint="Échéances d’aujourd’hui à J+7" />
        <Kpi tone="sky" label="30 prochains jours" value={money(t.next30)} hint={`${t.unpaidCount} facture${t.unpaidCount > 1 ? "s" : ""} non réglée${t.unpaidCount > 1 ? "s" : ""} au total`} />
        <Kpi tone={short ? "rose" : "emerald"} label="Caisse disponible" value={data.cash === null ? "—" : money(data.cash)} hint={short ? "Insuffisante pour la semaine" : "Couvre les échéances de la semaine"} />
      </div>
      {short && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-900">Les paiements des 7 prochains jours ({money(t.next7)}) dépassent la caisse théorique ({money(data.cash ?? 0)}). Priorisez les factures en retard et décalez les achats non urgents.</p>}
      {t.estimatedCount > 0 && <p className="rounded-xl bg-slate-100 p-4 text-sm text-slate-700">{t.estimatedCount} facture{t.estimatedCount > 1 ? "s n’ont" : " n’a"} pas d’échéance saisie : elle{t.estimatedCount > 1 ? "s sont placées" : " est placée"} à {data.termDays} jours après {t.estimatedCount > 1 ? "leur" : "sa"} création (« estimée »). Fixez la vraie date ci-dessous.</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-green-50 p-4 text-sm text-green-800">{notice}</p>}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button onClick={() => { setMonth(m => shiftMonth(m, -1)); setSelected(null); }} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50" aria-label="Mois précédent">‹</button>
            <h2 className="min-w-44 text-center text-lg font-semibold capitalize text-slate-900">{MONTHS[Number(month.slice(5)) - 1]} {month.slice(0, 4)}</h2>
            <button onClick={() => { setMonth(m => shiftMonth(m, 1)); setSelected(null); }} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50" aria-label="Mois suivant">›</button>
            <button onClick={() => { setMonth(monthKey(data.today)); setSelected(null); }} className="ml-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Aujourd’hui</button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <select aria-label="Type" value={kind} onChange={e => setKind(e.target.value as typeof kind)} className={field}>
              <option value="ALL">Achats et dépenses</option><option value="SUPPLIER">Achats fournisseurs</option><option value="EXPENSE">Dépenses</option>
            </select>
            <label className="flex items-center gap-2 text-slate-700"><input type="checkbox" checked={showPaid} onChange={e => setShowPaid(e.target.checked)} className="h-4 w-4" />Afficher les factures payées</label>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <div className="grid min-w-[640px] grid-cols-7 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200">
            {WEEKDAYS.map(d => <div key={d} className="bg-slate-50 px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">{d}</div>)}
            {monthGrid(month).map(day => {
              const items = byDay.get(day) ?? [];
              const due = items.reduce((n, i) => n + i.remaining, 0);
              const inMonth = monthKey(day) === month;
              const isToday = day === data.today;
              return (
                <button key={day} onClick={() => setSelected(selected === day ? null : day)} aria-pressed={selected === day}
                  className={`flex min-h-24 flex-col gap-1 p-1.5 text-left transition ${inMonth ? "bg-white hover:bg-slate-50" : "bg-slate-50 text-slate-400"} ${selected === day ? "ring-2 ring-inset ring-brand-600" : ""}`}>
                  <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-semibold ${isToday ? "bg-brand-700 text-white" : ""}`}>{Number(day.slice(8))}</span>
                  {items.slice(0, 2).map(i => (
                    <span key={i.id} className={`truncate rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ${STATUS[i.status].chip}`} title={`${i.party} · ${money(i.remaining || i.amount)}`}>
                      {i.party}
                    </span>
                  ))}
                  {items.length > 2 && <span className="text-[11px] text-slate-500">+{items.length - 2} autre{items.length > 3 ? "s" : ""}</span>}
                  {due > 0 && <span className="mt-auto text-[11px] font-semibold tabular-nums text-slate-700">{money(due)}</span>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600">
          {(Object.keys(STATUS) as PaymentStatus[]).map(s => <span key={s} className="flex items-center gap-1.5"><i className={`h-2.5 w-2.5 rounded-full ${STATUS[s].dot}`} />{STATUS[s].label}</span>)}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">{selected ? `Échéances du ${dayLabel(selected)}` : "Factures à régler"}</h2>
          {selected && <button onClick={() => setSelected(null)} className="text-sm font-medium text-brand-700 underline">Voir toutes les factures</button>}
        </div>
        {list.length === 0
          ? <p className="mt-4 rounded-xl bg-emerald-50/60 p-6 text-center text-sm text-emerald-900">{selected ? "Aucune échéance ce jour-là." : "Aucune facture fournisseur à régler. 🎉"}</p>
          : <ul className="mt-4 space-y-3">{list.map(i => <PaymentRow key={i.id} item={i} money={money} decimals={data.decimals} busy={busy === i.id} locked={!!busy} onDue={d => void saveDue(i, d)} onPay={(a, m) => void pay(i, a, m)} />)}</ul>}
      </section>
    </div>
  );
}

function Kpi({ tone, label, value, hint }: { tone: "rose" | "amber" | "sky" | "emerald"; label: string; value: string; hint: string }) {
  const bar = { rose: "bg-rose-500", amber: "bg-amber-400", sky: "bg-sky-500", emerald: "bg-emerald-500" }[tone];
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${bar}`} />
      <p className="text-sm text-slate-600">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

function PaymentRow({ item, money, decimals, busy, locked, onDue, onPay }: {
  item: CalendarItem; money: (v: number) => string; decimals: number; busy: boolean; locked: boolean;
  onDue: (day: string) => void; onPay: (amount: string, method: string) => void;
}) {
  const [editing, setEditing] = useState<"due" | "pay" | null>(null);
  const [due, setDue] = useState(item.due);
  const [amount, setAmount] = useState((item.remaining / 10 ** decimals).toFixed(decimals));
  const [method, setMethod] = useState("TRANSFER");
  const late = item.status === "OVERDUE" ? `${-item.daysFromToday} j de retard` : item.status === "TODAY" ? "aujourd’hui" : item.daysFromToday > 0 ? `dans ${item.daysFromToday} j` : "";
  return (
    <li className={`relative overflow-hidden rounded-xl border border-slate-200 py-4 pl-5 pr-4 ${busy ? "opacity-60" : ""}`}>
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1.5 ${STATUS[item.status].dot}`} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${STATUS[item.status].chip}`}>{STATUS[item.status].label}</span>
            <h3 className="font-semibold text-slate-900">{item.party}</h3>
            <span className="text-xs text-slate-500">{item.kind === "SUPPLIER" ? "Achat fournisseur" : "Dépense"}</span>
          </div>
          <p className="mt-1 text-sm text-slate-600">{item.label} · <span className="font-mono text-xs">{item.reference}</span></p>
          <p className="mt-1 text-xs text-slate-500">Échéance {dayLabel(item.due)}{item.estimated ? " (estimée)" : ""}{late ? ` · ${late}` : ""}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold tabular-nums text-slate-900">{money(item.remaining || item.amount)}</p>
          {item.paid > 0 && item.remaining > 0 && <p className="text-xs text-slate-500">sur {money(item.amount)}</p>}
        </div>
      </div>
      {item.remaining > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button onClick={() => setEditing(editing === "pay" ? null : "pay")} disabled={locked} className="rounded-lg bg-brand-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Enregistrer un règlement</button>
          <button onClick={() => setEditing(editing === "due" ? null : "due")} disabled={locked} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 disabled:opacity-50">{item.estimated ? "Fixer l’échéance" : "Modifier l’échéance"}</button>
        </div>
      )}
      {editing === "due" && (
        <form onSubmit={e => { e.preventDefault(); onDue(due); setEditing(null); }} className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm">
          <label className="flex items-center gap-2">Échéance<input type="date" required value={due} onChange={e => setDue(e.target.value)} className={field} /></label>
          <button className="rounded-lg bg-brand-700 px-3 py-1.5 font-semibold text-white">Enregistrer</button>
          {!item.estimated && <button type="button" onClick={() => { onDue(""); setEditing(null); }} className="rounded-lg border border-slate-300 px-3 py-1.5">Revenir à l’estimation</button>}
        </form>
      )}
      {editing === "pay" && (
        <form onSubmit={e => { e.preventDefault(); onPay(amount, method); setEditing(null); }} className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm">
          <label className="flex items-center gap-2">Montant<input type="number" required min={1 / 10 ** decimals} max={item.remaining / 10 ** decimals} step={1 / 10 ** decimals} value={amount} onChange={e => setAmount(e.target.value)} className={`${field} w-32`} /></label>
          <select aria-label="Mode" value={method} onChange={e => setMethod(e.target.value)} className={field}><option value="TRANSFER">Virement</option><option value="CASH">Espèces</option></select>
          <button className="rounded-lg bg-brand-700 px-3 py-1.5 font-semibold text-white">Confirmer</button>
          <span className="text-xs text-slate-500">Enregistre un paiement déjà effectué ; aucun virement n’est déclenché.</span>
        </form>
      )}
    </li>
  );
}
