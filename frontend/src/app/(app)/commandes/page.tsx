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
  const roleTitles: Record<string, { title: string; description: string }> = {
    PATRON: { title: "Commandes", description: "Vue complète, affectation des livraisons et suivi de l’équipe." },
    CAISSIER: { title: "Comptoir", description: "Validez, encaissez et confirmez les retraits. Les livraisons et la cuisine restent séparées." },
    CHEF: { title: "Cuisine", description: "Préparez les commandes acceptées et signalez les incidents de cuisine." },
    LIVREUR: { title: "Mes livraisons", description: "Consultez uniquement les commandes qui vous sont affectées." },
  };
  const role = me.user.role ?? "";
  const header = roleTitles[role] ?? roleTitles.PATRON;
  return <><PageHeader title={header.title} description={header.description} /><OrderBoard user={me.user} /></>;
}
