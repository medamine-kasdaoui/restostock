import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ClientShell } from "@/components/client/ClientShell";
import { getMe, getPublicRestaurant } from "@/lib/api-server";

/**
 * /reserver vit hors du groupe "(espace)" mais appartient bien a l'espace
 * client : on lui donne la meme coquille (en-tete + barre du bas fixe).
 * La redirection conserve next=/reserver pour y revenir apres connexion.
 */
export default async function ReserveLayout({ children }: { children: ReactNode }) {
  const me = await getMe();
  if (!me) redirect("/client/connexion?next=/reserver");
  if (me.user.accountType !== "CLIENT") redirect("/accueil");
  const restaurant = await getPublicRestaurant();
  return (
    <ClientShell me={me} restaurantSlug={restaurant?.slug ?? null}>
      {children}
    </ClientShell>
  );
}
