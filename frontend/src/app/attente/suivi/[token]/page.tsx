import type { Metadata } from "next";
import { QueueTracking } from "@/components/queue/QueueTracking";

export const metadata: Metadata = { title: "Suivi de votre file d’attente" };

export default async function QueueTrackingPage({ params }: PageProps<"/attente/suivi/[token]">) {
  const { token } = await params;
  return <main className="min-h-dvh bg-slate-50 px-4 py-10"><QueueTracking token={token} /></main>;
}