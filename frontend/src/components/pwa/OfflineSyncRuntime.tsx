"use client";

import { useEffect, useState } from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import {
  listMutations,
  OFFLINE_QUEUE_EVENT,
  OFFLINE_SYNC_EVENT,
  removeMutation,
  setOfflineScope,
  syncMutations,
  type OfflineMutation,
  type OfflineScope,
} from "@/lib/offline-outbox";

export function OfflineSyncRuntime({
  userId,
  organizationId,
  scope: providedScope,
  persistScope = true,
}: { userId?: string; organizationId?: string | null; scope?: OfflineScope; persistScope?: boolean }) {
  const online = useOnlineStatus();
  const [items, setItems] = useState<OfflineMutation[]>([]);
  const scope = providedScope ?? { userId: userId ?? "", organizationId: organizationId ?? "global" };

  useEffect(() => {
    let active = true;
    if (persistScope) setOfflineScope(scope);

    const refresh = async () => {
      try {
        const records = await listMutations(scope);
        if (active) setItems(records);
      } catch {
        if (active) setItems([]);
      }
    };
    const synchronize = async () => {
      if (!navigator.onLine) return;
      try { await syncMutations(scope); } catch { /* la file reste enregistrée pour la prochaine tentative */ }
      await refresh();
    };
    const onQueueChange = () => { void refresh(); if (navigator.onLine) void synchronize(); };
    const onSyncComplete = () => window.location.reload();
    const onOnline = () => { void synchronize(); };

    void (async () => {
      await refresh();
      if (navigator.onLine) await synchronize();
    })();
    window.addEventListener(OFFLINE_QUEUE_EVENT, onQueueChange);
    window.addEventListener(OFFLINE_SYNC_EVENT, onSyncComplete);
    window.addEventListener("online", onOnline);
    const retryTimer = window.setInterval(() => { if (navigator.onLine) void synchronize(); }, 20_000);
    return () => {
      active = false;
      window.removeEventListener(OFFLINE_QUEUE_EVENT, onQueueChange);
      window.removeEventListener(OFFLINE_SYNC_EVENT, onSyncComplete);
      window.removeEventListener("online", onOnline);
      window.clearInterval(retryTimer);
    };
    // Scope values are primitive and identify the authenticated account context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope.userId, scope.organizationId, persistScope]);

  const pending = items.filter(item => item.state !== "REVIEW").length;
  const review = items.filter(item => item.state === "REVIEW").length;
  if (items.length === 0) return null;

  return (
    <aside className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-3 z-[60] w-[min(22rem,calc(100vw-1.5rem))] lg:bottom-4" aria-label="Synchronisation hors ligne">
      <details className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-slate-800">
          <span className={`mr-2 inline-block h-2 w-2 rounded-full ${online ? "bg-brand-600" : "bg-amber-500"}`} />
          {pending > 0 ? `${pending} opération${pending > 1 ? "s" : ""} à synchroniser` : `${review} opération${review > 1 ? "s" : ""} à vérifier`}
          {review > 0 && <span className="ml-2 text-amber-700">· {review} à vérifier</span>}
        </summary>
        <div className="max-h-72 space-y-2 overflow-y-auto border-t border-slate-100 p-3">
          <p className="text-xs leading-5 text-slate-600">
            {online ? "Les opérations sont envoyées dans l’ordre. Les erreurs nécessitent votre vérification." : "Les opérations sont gardées sur cet appareil et partiront au retour du réseau."}
          </p>
          {items.map(item => (
            <div key={item.id} className="rounded-lg border border-slate-200 p-3 text-xs">
              <p className="font-semibold text-slate-800">{item.method} {item.path}</p>
              <p className="mt-1 text-slate-500">{item.state === "SYNCING" ? "Synchronisation…" : item.state === "REVIEW" ? "Vérification requise" : "En attente"}</p>
              {item.message && <p className="mt-1 text-amber-800">{item.message}</p>}
              {item.state === "REVIEW" && <button type="button" onClick={() => {
                if (window.confirm("Vérifiez d’abord dans le module si l’opération a déjà été appliquée. La supprimer peut permettre une nouvelle tentative et créer un doublon.")) void removeMutation(item.id);
              }} className="mt-2 min-h-9 rounded-md border border-slate-300 px-3 font-semibold text-slate-700">Vérifier puis supprimer</button>}
            </div>
          ))}
        </div>
      </details>
    </aside>
  );
}
