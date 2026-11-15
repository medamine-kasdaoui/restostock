import { redirect } from "next/navigation";
import { getMe, homeFor } from "@/lib/api-server";

/** "/" n'affiche rien : on envoie chacun vers la page adaptee a son profil. */
export default async function Home() {
  const me = await getMe();
  redirect(me ? homeFor(me) : "/connexion");
}
