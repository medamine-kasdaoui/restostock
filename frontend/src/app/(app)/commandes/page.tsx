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
  return <><PageHeader title="Commandes" description="Validez les commandes, suivez la cuisine et gérez les retraits ou les livraisons." /><OrderBoard user={me.user} /></>;
}
