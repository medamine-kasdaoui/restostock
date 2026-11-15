import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";
import { MODULES } from "@/lib/modules";
import { NAV_ITEMS } from "@/lib/navigation";
import { canAny } from "@/lib/permissions";

export const metadata: Metadata = { title: "Accueil" };

function greeting(timezone: string) {
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hourCycle: "h23", timeZone: timezone }).format(new Date()));
  return hour >= 18 || hour < 5 ? "Bonsoir" : "Bonjour";
}

/**
 * Page d'accueil commune a tous les profils (premiere page apres la connexion).
 * Composant serveur : les tuiles sont filtrees selon les permissions de la personne,
 * chaque page revérifiant ensuite l'acces de son cote.
 */
export default async function HomePage() {
  const me = await requireMe();
  const modules = MODULES.filter((m) => canAny(me.user, m.anyOf));
  const admin = NAV_ITEMS.filter((i) => i.group === "administration" && (!i.anyOf || canAny(me.user, i.anyOf)));
  const context = me.user.organizationName ?? "Plateforme RestoStock";

  return (
    <>
      <PageHeader title={`${greeting(me.timezone)} ${me.user.firstName}`} description={`${me.user.roleLabel} · ${context}`} />

      {modules.length > 0 && (
        <section aria-labelledby="titre-modules" className="mb-8">
          <h2 id="titre-modules" className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Vos modules</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {modules.map((m) => (
              <li key={m.id}>
                <Link href={m.href} className="flex h-full gap-4 rounded-xl border border-slate-200 bg-white p-4 hover:border-brand-500 active:bg-slate-50">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                    <Icon name={m.icon} className="h-6 w-6" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-slate-900">{m.title}</span>
                    <span className="block text-sm text-slate-600">{m.tagline}</span>
                    <span className="mt-2 inline-block"><Badge tone="info">{m.id === "finance" || m.id === "personnel" ? "Intégré" : "En développement"}</Badge></span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {admin.length > 0 && (
        <section aria-labelledby="titre-admin">
          <h2 id="titre-admin" className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Administration</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {admin.map((i) => (
              <li key={i.href}>
                <Link href={i.href} className="flex h-full flex-col items-start gap-2 rounded-xl border border-slate-200 bg-white p-4 hover:border-brand-500 active:bg-slate-50">
                  <Icon name={i.icon} className="h-6 w-6 text-brand-700" />
                  <span className="text-sm font-semibold text-slate-900">{i.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {modules.length === 0 && admin.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-700">
          Aucune rubrique n&apos;est encore disponible pour votre rôle. Vous pouvez gérer votre mot de passe depuis <strong>Mon compte</strong>.
        </p>
      )}
    </>
  );
}
