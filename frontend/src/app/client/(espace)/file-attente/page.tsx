import type { Metadata } from "next";
import { apiGetClient } from "@/lib/api-server";
import { EmptyState, PageHeader } from "@/components/ui/States";

export const metadata: Metadata = { title: "Mes passages en file" };
type QueueHistoryItem = { id: string; businessDate: string; dailyNumber: number; name: string; partySize: number; phone: string | null; status: string; restaurantName: string; tableLabel: string | null; createdAt: string };
const statusLabels: Record<string, string> = { waiting: "En attente", called: "Appelé", seated: "Installé", absent: "Absent", removed: "Retiré" };

export default async function ClientQueueHistoryPage() {
  const result = await apiGetClient<{ items: QueueHistoryItem[] }>("/client/queue");
  const items = result?.items ?? [];
  return <><PageHeader title="Mes passages en file" description="Retrouvez les files d’attente auxquelles vous avez participé avec votre compte client." />
    {items.length ? <div className="space-y-3">{items.map((item) => <article key={item.id} className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-semibold text-slate-900">{item.restaurantName} · N° {item.dailyNumber}</h2><p className="mt-1 text-sm text-slate-600">{new Date(item.createdAt).toLocaleString("fr-FR")} · {item.partySize} {item.partySize > 1 ? "personnes" : "personne"}</p>{item.tableLabel && <p className="text-sm text-slate-600">{item.tableLabel}</p>}</div><span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium">{statusLabels[item.status] ?? item.status}</span></div></article>)}</div> : <EmptyState title="Aucun passage enregistré" description="Les passages effectués sans connexion restent consultables avec leur lien de suivi, mais ne sont pas ajoutés à cet historique." />}
  </>;
}