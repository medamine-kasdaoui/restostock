import { Badge } from "@/components/ui/Badge";
import { Card, CardTitle } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Forbidden, PageHeader } from "@/components/ui/States";
import { requireMe } from "@/lib/api-server";
import { moduleById } from "@/lib/modules";
import { canAny } from "@/lib/permissions";

/**
 * Page "en construction" d'un module d'equipe. Elle est deja branchee sur
 * l'authentification : session obligatoire (layout) et permission verifiee ici.
 * Le developpeur du module la remplace par son propre contenu.
 */
export async function ModulePlaceholder({ id }: { id: string }) {
  const me = await requireMe();
  const mod = moduleById(id);
  if (!canAny(me.user, mod.anyOf)) return <Forbidden />;

  return (
    <>
      <PageHeader title={mod.title} description={mod.tagline} actions={<Badge tone="info">En cours de développement</Badge>} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardTitle>Ce que ce module permettra</CardTitle>
          <ul className="space-y-3">
            {mod.features.map((f) => (
              <li key={f} className="flex items-start gap-3 text-sm text-slate-700">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-300" aria-hidden="true" />
                {f}
              </li>
            ))}
            <li className="flex items-start gap-3 text-sm text-slate-700">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700" aria-hidden="true">
                <Icon name="chart" className="h-3.5 w-3.5" />
              </span>
              <span>
                <span className="font-medium">Intelligence artificielle :</span> {mod.ai}
              </span>
            </li>
          </ul>
        </Card>

        <Card className="h-fit">
          <CardTitle>Votre accès</CardTitle>
          <p className="text-sm text-slate-700">
            Connecté en tant que <span className="font-medium">{me.user.roleLabel}</span>
            {me.user.organizationName ? ` · ${me.user.organizationName}` : ""}.
          </p>
          <p className="mt-2 text-sm text-slate-600">Cette rubrique sera disponible prochainement.</p>
        </Card>
      </div>

      {/* Aide pour l'equipe : repliee par defaut, sans incidence pour les utilisateurs. */}
      <details className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-700">
        <summary className="cursor-pointer font-medium">Pour le développeur du module (membre {mod.member})</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5">
          <li>
            Page à remplacer : <code className="rounded bg-slate-100 px-1">{mod.frontendDir}page.tsx</code>
          </li>
          <li>
            Backend à créer : <code className="rounded bg-slate-100 px-1">{mod.backendDir}</code>
          </li>
          <li>
            Accès actuel (au moins une permission) : <code className="rounded bg-slate-100 px-1">{mod.anyOf.join(", ")}</code>
          </li>
          <li>Mode d&apos;emploi : INTEGRATION.md (protéger API et pages, filtrer par organisationId).</li>
        </ul>
      </details>
    </>
  );
}
