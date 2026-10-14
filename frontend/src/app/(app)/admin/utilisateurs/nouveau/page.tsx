import type { Metadata } from "next";
import { EmployeeForm } from "@/components/forms/EmployeeForm";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";
import { can, Permission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Nouveau compte" };

export default async function NewUserPage() {
  const me = await requireMe();
  if (!can(me.user, Permission.USERS_MANAGE)) return <Forbidden />;
  return (
    <>
      <PageHeader title="Nouveau compte" description={`Ajouter un membre de l'équipe de ${me.user.organizationName}.`} />
      <EmployeeForm />
    </>
  );
}
