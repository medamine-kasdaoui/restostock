import Link from "next/link";
import type { Metadata } from "next";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { OrderBoard } from "@/components/orders/OrderBoard";
import { requireMe } from "@/lib/api-server";
import { canAny } from "@/lib/permissions";
import { moduleById } from "@/lib/modules";

export const metadata: Metadata = { title: "Commandes" };
export default async function Page() {
  const me = await requireMe();
  const mod = moduleById("commandes");
  if (!canAny(me.user, mod.anyOf)) return <Forbidden />;
  return <><PageHeader title="Commandes" description="Validez les commandes, suivez la cuisine et gérez les retraits ou les livraisons." />{canAny(me.user,["payments.record","analytics.view"]) && <Link href="/finance/clients" className="mb-5 inline-block rounded-lg border border-brand-500 bg-white px-4 py-2 text-sm font-semibold text-brand-800">Paiements clients et suivi financier →</Link>}<OrderBoard user={me.user} /></>;
}
