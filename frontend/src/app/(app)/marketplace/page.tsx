import Link from "next/link";
import {requireMe} from "@/lib/api-server";
import {canAny} from "@/lib/permissions";
import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/modules/ModulePlaceholder";

export const metadata: Metadata = { title: "Marketplace" };

/**
 * Module "Marketplace" — page provisoire.
 * Remplacez <ModulePlaceholder /> par votre interface. Gardez la verification
 * d'acces en tete de page (voir INTEGRATION.md, section 5).
 */
export default async function Page() {
  const me = await requireMe();
  return <><ModulePlaceholder id="marketplace" />{canAny(me.user,["analytics.view","supplier.payments.manage"]) && <div className="mt-5 rounded-xl border bg-white p-5"><h2 className="font-semibold">Suivi financier des fournisseurs</h2><p className="my-2 text-sm text-slate-600">Les achats peuvent être enregistrés manuellement dans Finance. La synchronisation des commandes fournisseurs attend le module Marketplace.</p><Link className="text-brand-700 underline" href={me.user.permissions.includes("supplier.payments.manage")?"/finance/clients":"/finance/fournisseurs"}>Ouvrir les règlements →</Link></div>}</>;
}
