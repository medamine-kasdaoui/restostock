import type { Metadata } from "next";
import { ClientProfileForm } from "@/components/client/ClientProfileForm";
import { PageHeader } from "@/components/ui/States";
import { apiGetClient, requireClientMe } from "@/lib/api-server";
import type { ClientProfile } from "@/lib/types";

export const metadata: Metadata = { title: "Mon compte" };

const fullDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" });

/** Coordonnees du compte client : lecture + mise a jour (validation serveur). */
export default async function AccountPage() {
  const me = await requireClientMe();
  const profile = await apiGetClient<ClientProfile>("/client/profile");

  return (
    <>
      <PageHeader title="Mon compte" description={`Client depuis le ${profile ? fullDate.format(new Date(profile.createdAt)) : "—"}`} />

      <div className="grid gap-6 lg:grid-cols-3">
        <section aria-labelledby="titre-coordonnees" className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-2">
          <h2 id="titre-coordonnees" className="mb-4 text-sm font-semibold tracking-wide text-slate-500 uppercase">Mes coordonnées</h2>
          {profile ? (
            <ClientProfileForm profile={profile} />
          ) : (
            <p className="text-sm text-slate-600">Impossible de charger votre profil. Réessayez plus tard.</p>
          )}
        </section>

        <aside className="space-y-6">
          <section aria-labelledby="titre-session" className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 id="titre-session" className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Ma session</h2>
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-slate-500">Connecté en tant que</dt>
                <dd className="text-slate-900">{me.user.firstName} {me.user.lastName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Dernière connexion</dt>
                <dd className="text-slate-900">
                  {profile?.lastLoginAt ? fullDate.format(new Date(profile.lastLoginAt)) : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Type de compte</dt>
                <dd className="text-slate-900">Compte client</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="titre-liens" className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 id="titre-liens" className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Raccourcis</h2>
            <ul className="space-y-2 text-sm">
              <li><a href="/client/commandes" className="font-semibold text-brand-700 hover:underline">Mes commandes</a></li>
              <li><a href="/client/reservations" className="font-semibold text-brand-700 hover:underline">Mes réservations</a></li>
              <li><a href="/reserver" className="font-semibold text-brand-700 hover:underline">Réserver une table</a></li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
