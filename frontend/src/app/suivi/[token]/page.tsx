import type { Metadata } from "next";
import { TrackingClient } from "@/components/orders/TrackingClient";

export const metadata: Metadata = { title: "Suivi de commande" };
export default async function Page({ params }: PageProps<"/suivi/[token]">) {
  const { token } = await params;
  return <TrackingClient token={token} />;
}
