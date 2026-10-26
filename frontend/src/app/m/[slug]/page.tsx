import type { Metadata } from "next";
import { MenuClient } from "@/components/orders/MenuClient";

export const metadata: Metadata = { title: "Menu et commande" };
export default async function Page({ params }: PageProps<"/m/[slug]">) {
  const { slug } = await params;
  return <MenuClient key={slug} slug={slug} />;
}
