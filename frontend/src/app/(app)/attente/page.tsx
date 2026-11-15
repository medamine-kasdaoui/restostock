import type { Metadata } from "next";
import { PageHeader, Forbidden } from "@/components/ui/States";
import { QueueWorkspace } from "@/components/queue/QueueWorkspace";
import { requireMe } from "@/lib/api-server";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "File d’attente" };

export default async function QueuePage() {
  const me = await requireMe();
  if (!can(me.user, "queue.manage")) return <Forbidden />;
  return <><PageHeader title="File d’attente virtuelle" description="Appelez les groupes, suivez les tables et gérez l’attente du restaurant." /><QueueWorkspace canConfigure={can(me.user, "queue.configure")} /></>;
}