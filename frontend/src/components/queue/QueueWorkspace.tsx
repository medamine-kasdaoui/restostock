"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import { Alert, StatCard } from "@/components/ui/States";

type QueueStatus = "waiting" | "called" | "seated" | "absent" | "removed";
type QueueItem = {
  id: string; dailyNumber: number; name: string; partySize: number; phone: string | null; status: QueueStatus;
  tableId: string | null; tableLabel: string | null; callExpiresAt: string | null; createdAt: string; statusReason: string | null;
};
type QueueTable = { id: string; label: string; capacity: number; active: boolean; state: "FREE" | "OCCUPIED" | "RESERVED" };
type QueueSettings = { restaurantSlug: string; averageOccupancyMinutes: number; suspended: boolean; suspensionReason: string | null };
type QueueData = { businessDate: string; items: QueueItem[]; tables: QueueTable[]; waitingGroups: number; peopleWaiting: number; warnings: { dailyNumber: number; message: string }[]; settings: Omit<QueueSettings, "restaurantSlug"> };
type Dashboard = { peopleWaiting: number; groupsWaiting: number; absentCount: number; averageWaitMinutes: number; averageOccupancyMinutes: number; averageWaitByHour: { hour: string; averageWaitMinutes: number; groups: number }[] };

const labels: Record<QueueStatus, string> = { waiting: "En attente", called: "Appelé · 5 min", seated: "Installé", absent: "Absent", removed: "Retiré" };
const tableTone = { FREE: "border-emerald-200 bg-emerald-50", OCCUPIED: "border-orange-200 bg-orange-50", RESERVED: "border-violet-200 bg-violet-50" };

export function QueueWorkspace({ canConfigure }: { canConfigure: boolean }) {
  const [data, setData] = useState<QueueData | null>(null);
  const [settings, setSettings] = useState<QueueSettings | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [selectedTables, setSelectedTables] = useState<Record<string, string>>({});
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [suspensionReason, setSuspensionReason] = useState("");
  const [averageDraft, setAverageDraft] = useState("");
  const [newTableLabel, setNewTableLabel] = useState("");
  const [newTableCapacity, setNewTableCapacity] = useState("2");
  const [busy, setBusy] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async (manual = false) => {
    if (manual) {
      setRefreshing(true);
      setError("");
      setNotice("");
    }
    try {
      const [queue, config] = await Promise.all([
        api<QueueData>("/queue"),
        api<QueueSettings>("/queue/settings"),
      ]);
      setData(queue);
      setSettings(config);
      setSelectedTables((previous) => {
        const next = { ...previous };
        for (const item of queue.items) {
          if (!next[item.id]) next[item.id] = queue.tables.find((table) => table.active && table.state === "FREE" && table.capacity >= item.partySize)?.id ?? "";
        }
        return next;
      });
      if (canConfigure) setDashboard(await api<Dashboard>("/queue/dashboard"));
      setError("");
      if (manual) setNotice(`Données actualisées à ${new Date().toLocaleTimeString("fr-FR")}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Impossible de charger la file d’attente.");
    } finally {
      if (manual) setRefreshing(false);
    }
  }, [canConfigure]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 8000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function mutate(path: string, method: "POST" | "PATCH" | "DELETE", body: unknown, message: string) {
    setBusy(path);
    setError("");
    setNotice("");
    try {
      await api(path, { method, ...(body === undefined ? {} : { body }) });
      setNotice(message);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Action impossible.");
    } finally {
      setBusy("");
    }
  }

  function addTable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void mutate("/queue/tables", "POST", { label: newTableLabel, capacity: Number(newTableCapacity) }, "Table ajoutée.");
    setNewTableLabel("");
  }

  function saveAverage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const averageOccupancyMinutes = Number(averageDraft || settings?.averageOccupancyMinutes || 45);
    if (!Number.isInteger(averageOccupancyMinutes) || averageOccupancyMinutes < 15 || averageOccupancyMinutes > 240) {
      setError("La durée moyenne doit être comprise entre 15 et 240 minutes.");
      return;
    }
    void mutate("/queue/settings", "PATCH", { averageOccupancyMinutes }, "Durée moyenne mise à jour.");
    setAverageDraft("");
  }

  function suspendQueue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (suspensionReason.trim().length < 10) { setError("Indiquez un motif d’au moins 10 caractères."); return; }
    void mutate("/queue/settings", "PATCH", { suspended: true, suspensionReason: suspensionReason.trim() }, "Inscriptions suspendues.");
  }

  function editTable(table: QueueTable) {
    const label = window.prompt("Nom de la table", table.label);
    if (!label?.trim()) return;
    const rawCapacity = window.prompt("Nombre de places (1 à 50)", String(table.capacity));
    if (rawCapacity === null) return;
    const capacity = Number(rawCapacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) { setError("Capacité invalide (1 à 50 places)."); return; }
    void mutate(`/queue/tables/${table.id}`, "PATCH", { label: label.trim(), capacity }, "Table modifiée.");
  }

  function retireTable(table: QueueTable) {
    if (window.confirm(`Retirer ${table.label} du plan ?`)) void mutate(`/queue/tables/${table.id}`, "PATCH", { active: false }, "Table retirée du plan.");
  }

  const activeTables = data?.tables.filter((table) => table.active) ?? [];
  const activeItems = data?.items.filter((item) => item.status === "waiting" || item.status === "called") ?? [];

  return (
    <div className="space-y-6">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      {settings?.suspended && <Alert tone="warning">Inscriptions suspendues : {settings.suspensionReason || "motif non précisé"}</Alert>}

      {canConfigure && dashboard && (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicateurs du jour">
          <StatCard label="Personnes en attente" value={dashboard.peopleWaiting} />
          <StatCard label="Groupes en attente" value={dashboard.groupsWaiting} />
          <StatCard label="Attente moyenne" value={`${dashboard.averageWaitMinutes} min`} />
          <StatCard label="Absents aujourd’hui" value={dashboard.absentCount} />
        </section>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-semibold text-slate-900">Plan des tables</h2><p className="text-sm text-slate-600">Vert : libre · orange : occupée · violet : réservée ou appelée.</p></div>
          {settings?.restaurantSlug && <a className="rounded-lg border border-brand-600 px-3 py-2 text-sm font-semibold text-brand-800 hover:bg-brand-50" href={`/attente/affichage/${settings.restaurantSlug}`} target="_blank" rel="noreferrer">Ouvrir l’écran d’entrée</a>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeTables.map((table) => (
            <article key={table.id} className={`rounded-xl border p-3 ${tableTone[table.state]}`}>
              <div className="flex items-start justify-between gap-2"><div><p className="font-semibold text-slate-900">{table.label}</p><p className="text-sm text-slate-700">{table.capacity} places · {table.state === "FREE" ? "Libre" : table.state === "OCCUPIED" ? "Occupée" : "Réservée"}</p></div>
                {canConfigure && <div className="flex gap-2 text-xs"><button className="underline" onClick={() => editTable(table)}>Modifier</button><button className="text-red-700 underline" onClick={() => retireTable(table)}>Retirer</button></div>}
              </div>
              {table.state !== "RESERVED" && <div className="mt-3 flex gap-2"><button disabled={busy !== "" || table.state === "FREE"} className="rounded-md border bg-white px-2 py-1 text-xs disabled:opacity-50" onClick={() => void mutate(`/queue/tables/${table.id}/state`, "PATCH", { state: "FREE" }, `${table.label} est libre.`)}>Marquer libre</button><button disabled={busy !== "" || table.state === "OCCUPIED"} className="rounded-md border bg-white px-2 py-1 text-xs disabled:opacity-50" onClick={() => void mutate(`/queue/tables/${table.id}/state`, "PATCH", { state: "OCCUPIED" }, `${table.label} est occupée.`)}>Marquer occupée</button></div>}
            </article>
          ))}
          {!activeTables.length && <p className="text-sm text-slate-600">Aucune table configurée pour le moment.</p>}
        </div>
        {canConfigure && <form onSubmit={addTable} className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
          <label className="grid gap-1 text-sm">Nom de la table<input required maxLength={60} value={newTableLabel} onChange={(e) => setNewTableLabel(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" placeholder="Terrasse 1" /></label>
          <label className="grid gap-1 text-sm">Places<input required type="number" min={1} max={50} value={newTableCapacity} onChange={(e) => setNewTableCapacity(e.target.value)} className="w-28 rounded-lg border border-slate-300 px-3 py-2" /></label>
          <button disabled={busy !== ""} className="rounded-lg bg-brand-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Ajouter la table</button>
        </form>}
      </section>

      {canConfigure && settings && <section className="grid gap-4 lg:grid-cols-2">
        <form onSubmit={saveAverage} className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Durée moyenne d’occupation</h2><p className="mt-1 text-sm text-slate-600">Cette valeur sert à estimer l’attente, elle ne garantit pas une heure de passage.</p>
          <div className="mt-3 flex items-end gap-2"><label className="grid gap-1 text-sm">Minutes<input type="number" min={15} max={240} value={averageDraft || settings.averageOccupancyMinutes} onChange={(e) => setAverageDraft(e.target.value)} className="w-32 rounded-lg border border-slate-300 px-3 py-2" /></label><button disabled={busy !== ""} className="rounded-lg bg-brand-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Enregistrer</button></div>
        </form>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Inscriptions</h2><p className="mt-1 text-sm text-slate-600">Les personnes déjà inscrites restent dans la file si vous la suspendez.</p>
          {settings.suspended ? <button disabled={busy !== ""} onClick={() => { void mutate("/queue/settings", "PATCH", { suspended: false }, "Inscriptions reprises."); setSuspensionReason(""); }} className="mt-3 rounded-lg bg-brand-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Reprendre les inscriptions</button> : <form onSubmit={suspendQueue} className="mt-3 flex flex-wrap items-end gap-2"><label className="grid min-w-56 flex-1 gap-1 text-sm">Motif obligatoire<input minLength={10} maxLength={300} required value={suspensionReason} onChange={(e) => setSuspensionReason(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" placeholder="Fin de service, cuisine fermée…" /></label><button disabled={busy !== ""} className="rounded-lg border border-red-300 px-4 py-2 font-semibold text-red-800 disabled:opacity-50">Suspendre</button></form>}
        </div>
        {dashboard && <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-2"><h2 className="font-semibold">Attente moyenne par heure</h2><div className="mt-3 flex flex-wrap gap-2">{dashboard.averageWaitByHour.map((row) => <span key={row.hour} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">{row.hour} h · {row.averageWaitMinutes} min ({row.groups} groupes)</span>)}{!dashboard.averageWaitByHour.length && <p className="text-sm text-slate-600">Les indicateurs apparaîtront après les premiers appels.</p>}</div></div>}
      </section>}

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-semibold text-slate-900">File du jour</h2><p className="text-sm text-slate-600">{data?.businessDate ?? ""} · {data?.waitingGroups ?? 0} groupes en attente · actualisation toutes les 8 secondes</p></div><button disabled={busy !== "" || refreshing} onClick={() => void refresh(true)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">{refreshing ? "Actualisation…" : "Actualiser"}</button></div>
        {data?.warnings.map((warning) => <div key={warning.dailyNumber} className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">N° {warning.dailyNumber} : {warning.message}</div>)}
        <div className="space-y-3">
          {activeItems.map((item) => {
            const choices = activeTables.filter((table) => table.state === "FREE" && table.capacity >= item.partySize);
            return <article key={item.id} className="rounded-xl border border-slate-200 p-3 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h3 className="text-lg font-bold">N° {item.dailyNumber}</h3><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold">{labels[item.status]}</span></div><p className="mt-1 text-sm text-slate-700">{item.name} · {item.partySize} {item.partySize > 1 ? "personnes" : "personne"}{item.phone ? ` · ${item.phone}` : ""}</p>{item.tableLabel && <p className="text-sm text-slate-600">{item.tableLabel}</p>}</div>
                <div className="flex flex-wrap items-center gap-2">{item.status === "waiting" && <><select aria-label={`Table pour le groupe numéro ${item.dailyNumber}`} value={selectedTables[item.id] ?? ""} onChange={(e) => setSelectedTables((prev) => ({ ...prev, [item.id]: e.target.value }))} className="max-w-48 rounded-lg border border-slate-300 px-2 py-2 text-sm"><option value="">Choisir une table libre</option>{choices.map((table) => <option key={table.id} value={table.id}>{table.label} · {table.capacity} places</option>)}</select><button disabled={busy !== "" || !choices.length || !selectedTables[item.id]} onClick={() => void mutate(`/queue/${item.id}/call`, "POST", { tableId: selectedTables[item.id] }, `Le groupe n° ${item.dailyNumber} a été appelé.`)} className="rounded-lg bg-brand-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Appeler</button></>}
                  {item.status === "called" && <><button disabled={busy !== ""} onClick={() => void mutate(`/queue/${item.id}/seat`, "POST", undefined, `Le groupe n° ${item.dailyNumber} est installé.`)} className="rounded-lg bg-brand-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Installer</button><button disabled={busy !== ""} onClick={() => void mutate(`/queue/${item.id}/absent`, "POST", undefined, `Le groupe n° ${item.dailyNumber} est marqué absent.`)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50">Absent</button></>}
                  <button onClick={() => { setRemoveId(removeId === item.id ? null : item.id); setRemoveReason(""); }} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-800">Retirer</button></div>
              </div>
              {removeId === item.id && <form onSubmit={(event) => { event.preventDefault(); if (removeReason.trim().length < 3) return; void mutate(`/queue/${item.id}/remove`, "POST", { reason: removeReason.trim() }, `Le groupe n° ${item.dailyNumber} a été retiré.`); setRemoveId(null); }} className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3"><label className="grid min-w-56 flex-1 gap-1 text-sm">Motif obligatoire<input required minLength={3} maxLength={300} value={removeReason} onChange={(e) => setRemoveReason(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" /></label><button disabled={busy !== ""} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white">Confirmer le retrait</button></form>}
            </article>;
          })}
          {!activeItems.length && <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-600">Aucun groupe en attente pour le moment.</div>}
        </div>
      </section>
    </div>
  );
}