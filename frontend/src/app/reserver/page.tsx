import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ReservationForm } from "@/components/client/ReservationForm";
import { PageHeader } from "@/components/ui/States";
import { apiGetClient, getMe, getPublicRestaurant } from "@/lib/api-server";
import type { ClientProfile } from "@/lib/types";

export const metadata: Metadata = { title: "Réserver une table" };

/**
 * Reservation de table. Exige un compte client : la demande est rattachee au
 * client (jamais anonyme) et la capacite restante est calculee par le serveur.
 * Sans session, on revient ici apres la connexion (parametre next preserve).
 */
export default async function ReservePage() {
  const me = await getMe();
  if (!me) redirect("/client/connexion?next=/reserver");
  if (me.user.accountType !== "CLIENT") redirect("/accueil");

  const restaurant = await getPublicRestaurant();

  // Date par defaut : demain, dans le fuseau du restaurant (le passe est refuse).
  const timezone = me.timezone || "Africa/Tunis";
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const tomorrow = new Date(Date.UTC(Number(get("year")), Number(get("month")) - 1, Number(get("day")) + 1, 12)).toISOString().slice(0, 10);

  // Telephone pre-rempli depuis le profil (la meme source que « Mon compte »).
  const profile = await apiGetClient<ClientProfile>("/client/profile");
  const prefillPhone = profile?.phone ?? "";

  return (
    <>
      <PageHeader
        title="Réserver une table"
        description={
          restaurant
            ? `${restaurant.name}${restaurant.address ? ` · ${restaurant.address}` : ""} — disponibilité en temps réel.`
            : "Choisissez votre date, votre horaire et le nombre de couverts."
        }
      />

      <div className="max-w-3xl">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
          <ReservationForm
            slug={restaurant?.slug ?? null}
            prefillName={`${me.user.firstName} ${me.user.lastName}`.trim()}
            prefillPhone={prefillPhone}
            initialDate={tomorrow}
          />
        </div>
      </div>
    </>
  );
}
