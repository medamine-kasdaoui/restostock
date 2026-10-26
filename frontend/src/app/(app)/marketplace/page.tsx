import type { Metadata } from "next";
import { Marketplace } from "@/components/marketplace/Marketplace";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";
import { Permission, canAny } from "@/lib/permissions";

export const metadata: Metadata = { title: "Marketplace" };

export default async function Page() {
  const me = await requireMe();
  const isSupplier = me.user.organizationType === "SUPPLIER";
  const allowed = isSupplier
    ? [Permission.SUPPLIER_CATALOG_MANAGE, Permission.SUPPLIER_ORDERS_MANAGE, Permission.SUPPLIER_PAYMENTS_MANAGE]
    : [Permission.PURCHASE_REQUEST, Permission.PURCHASE_APPROVE, Permission.PURCHASE_RECEIVE, Permission.COSTS_VIEW];
  if (!canAny(me.user, allowed)) return <Forbidden />;
  const title = isSupplier ? "Marketplace fournisseur" : "Marketplace et achats";
  const description = isSupplier
    ? "Gérez votre catalogue, traitez les demandes et consultez les paiements reçus."
    : "Comparez les fournisseurs, envoyez vos demandes et suivez les réceptions et paiements.";
  return <><PageHeader title={title} description={description} /><Marketplace user={{ role: me.user.role, permissions: me.user.permissions, organizationType: me.user.organizationType }} /></>;
}
