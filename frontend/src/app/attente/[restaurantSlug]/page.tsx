import type { Metadata } from "next";
import { apiGetClient, getMe } from "@/lib/api-server";
import type { ClientProfile } from "@/lib/types";
import { QueueJoinForm } from "@/components/queue/QueueJoinForm";

export const metadata: Metadata = { title: "Rejoindre la file d’attente" };

export default async function PublicQueueJoinPage({ params }: PageProps<"/attente/[restaurantSlug]">) {
  const { restaurantSlug } = await params;
  const me = await getMe();
  const connectedClient = me?.user.accountType === "CLIENT";
  const profile = connectedClient ? await apiGetClient<ClientProfile>("/client/profile") : null;
  const initialName = connectedClient ? `${profile?.firstName ?? me!.user.firstName} ${profile?.lastName ?? me!.user.lastName}`.trim() : "";
  return <main className="min-h-dvh bg-slate-50 px-4 py-10"><QueueJoinForm slug={restaurantSlug} initialName={initialName} initialPhone={profile?.phone ?? ""} connectedClient={connectedClient} /></main>;
}