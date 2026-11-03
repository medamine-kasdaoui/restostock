import type { Metadata } from "next";
import { QueueEntranceDisplay } from "@/components/queue/QueueEntranceDisplay";

export const metadata: Metadata = { title: "Affichage de la file" };

export default async function QueueEntrancePage({ params }: PageProps<"/attente/affichage/[restaurantSlug]">) {
  const { restaurantSlug } = await params;
  return <QueueEntranceDisplay slug={restaurantSlug} />;
}