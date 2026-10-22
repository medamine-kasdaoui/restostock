import { Forbidden, PageHeader } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";
import { moduleById } from "@/lib/modules";
import { canAny } from "@/lib/permissions";

/**
 * Page vide d'un module d'equipe : seulement le titre, et le controle d'acces
 * (session obligatoire via le layout, permission verifiee ici).
 * Le developpeur du module ajoute son contenu sous l'en-tete.
 */
export async function ModulePlaceholder({ id }: { id: string }) {
  const me = await requireMe();
  const mod = moduleById(id);
  if (!canAny(me.user, mod.anyOf)) return <Forbidden />;
  return <PageHeader title={mod.title} description={mod.tagline} />;
}
