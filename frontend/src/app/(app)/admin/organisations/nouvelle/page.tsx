import type { Metadata } from "next";
import { OrganizationForm } from "@/components/forms/OrganizationForm";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Nouvelle organisation" };

export default async function NewOrganizationPage({ searchParams }: PageProps<"/admin/organisations/nouvelle">) {
  const me = await requireMe();
  if (!can(me.user, Permission.ORGANIZATIONS_MANAGE)) return <Forbidden />;
  const { type } = await searchParams;
  return (
    <>
      <PageHeader title="Nouvelle organisation" description="Créer un restaurant ou un fournisseur et son compte principal." />
      <OrganizationForm defaultType={type === "SUPPLIER" ? "SUPPLIER" : "RESTAURANT"} />
    </>
  );
}
