import type { Metadata } from "next";
import { ClientBottomNav } from "@/components/client/ClientBottomNav";
import { MenuClient } from "@/components/orders/MenuClient";
import { getMe } from "@/lib/api-server";

export const metadata: Metadata = { title: "Menu et commande" };

/**
 * Menu public : le contenu reste strictement le meme (maquette teal
 * d'origine), mais la BARRE DU BAS FIXE de l'espace client est presente sur
 * chaque page, comme demandé. Elle s'adapte au visiteur (liens de connexion)
 * ou au client connecte (navigation complete + deconnexion).
 */
export default async function Page({ params }: PageProps<"/m/[slug]">) {
  const { slug } = await params;
  const me = await getMe();
  // La barre n'apparait que pour un visiteur ou un client (jamais un compte equipe).
  const withNav = !me || me.user.accountType === "CLIENT";
  return (
    <div className={withNav ? "pb-24 lg:pb-0" : undefined}>
      <MenuClient key={slug} slug={slug} />
      {withNav && <ClientBottomNav menuHref={`/m/${slug}`} queueHref={`/attente/${slug}`} me={me} />}
    </div>
  );
}
