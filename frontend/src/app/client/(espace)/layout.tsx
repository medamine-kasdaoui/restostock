import type { ReactNode } from "react";
import { ClientShell } from "@/components/client/ClientShell";
import { getPublicRestaurant, requireClientMe } from "@/lib/api-server";

/**
 * Layout de toutes les pages AUTHENTIFIEES de l'espace client (groupe "(client)"
 * : les parentheses creent un groupe de routes sans changer l'URL).
 * requireClientMe() envoie vers /client/connexion si la session est absente,
 * et vers /connexion si la session appartient a un compte d'equipe.
 */
export default async function ClientLayout({ children }: { children: ReactNode }) {
  const me = await requireClientMe();
  const restaurant = await getPublicRestaurant();
  return (
    <ClientShell me={me} restaurantSlug={restaurant?.slug ?? null}>
      {children}
    </ClientShell>
  );
}
