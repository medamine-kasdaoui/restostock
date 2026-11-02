import { Forbidden, PageHeader } from "@/components/ui/States";
import { StaffTabs } from "@/components/staff/StaffTabs";
import { requireMe } from "@/lib/api-server";
import { moduleById } from "@/lib/modules";
import { can, canAny, Permission } from "@/lib/permissions";

/** Cadre commun du module : titre, onglets, controle d'acces (le serveur reverifie chaque appel). */
export default async function PersonnelLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const mod = moduleById("personnel");
  if (!canAny(me.user, mod.anyOf)) return <Forbidden />;
  return (
    <>
      <PageHeader title={mod.title} description={can(me.user, Permission.STAFF_READ) ? "Pilotez votre équipe : planning, présences, congés." : "Votre planning, votre pointage et vos congés."} />
      <StaffTabs canRead={can(me.user, Permission.STAFF_READ)} />
      {children}
    </>
  );
}
