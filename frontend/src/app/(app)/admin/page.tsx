import type { Metadata } from "next";
import Link from "next/link";
import { AuditList } from "@/components/admin/AuditList";
import { Badge } from "@/components/ui/Badge";
import { Card, CardTitle } from "@/components/ui/Card";
import { Alert, EmptyState, Forbidden, PageHeader, StatCard } from "@/components/ui/States";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDate } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/labels";
import { can, Permission } from "@/lib/permissions";
import type { OrganizationDashboard, PlatformDashboard } from "@/lib/types";

export const metadata: Metadata = { title: "Tableau de bord" };

/**
 * Composant SERVEUR : les chiffres sont recuperes sur le serveur puis envoyes
 * en HTML deja rempli (rendu cote serveur, chapitre 2). Aucun JavaScript
 * n'est necessaire dans le navigateur pour afficher cette page.
 */
export default async function DashboardPage() {
  const me = await requireMe();
  if (!can(me.user, Permission.DASHBOARD_VIEW)) return <Forbidden />;
  const data = await apiGet<OrganizationDashboard | PlatformDashboard>("/dashboard");
  if (!data) return <Forbidden />;

  return data.scope === "PLATFORM" ? (
    <Platform data={data} timezone={me.timezone} />
  ) : (
    <Organization data={data} timezone={me.timezone} canManageUsers={can(me.user, Permission.USERS_MANAGE)} />
  );
}

function Organization({ data, timezone, canManageUsers }: { data: OrganizationDashboard; timezone: string; canManageUsers: boolean }) {
  const roles = (["PATRON", "CHEF", "CAISSIER", "LIVREUR"] as const).filter((r) => data.staff.byRole[r]);
  return (
    <>
      <PageHeader title="Tableau de bord" description={`Administration · ${data.organization.name}`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Comptes actifs" value={data.staff.active} hint={`${data.staff.suspended} désactivé(s)`} />
        <StatCard label="Sessions ouvertes" value={data.security.activeSessions} hint="Connexions en cours" />
        <StatCard label="Échecs de connexion" value={data.security.failedLogins24h} hint="Dernières 24 h" />
        <StatCard label="Actions enregistrées" value={data.activity.actions7d} hint="7 derniers jours" />
      </div>

      {data.settingsWarnings.length > 0 && (
        <div className="mt-4 space-y-2">
          {data.settingsWarnings.map((w) => (
            <Alert key={w} tone="warning">
              {w} <Link href="/admin/parametres" className="font-semibold underline">Compléter les paramètres</Link>
            </Alert>
          ))}
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardTitle action={<Link href="/admin/utilisateurs" className="text-sm font-medium text-brand-700">Gérer</Link>}>
            Équipe active
          </CardTitle>
          {roles.length === 0 ? (
            <p className="text-sm text-slate-600">Aucun compte actif.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {roles.map((r) => (
                <li key={r} className="flex justify-between">
                  <span>{ROLE_LABELS[r]}</span>
                  <span className="font-semibold">{data.staff.byRole[r]}</span>
                </li>
              ))}
            </ul>
          )}
          {data.staff.pendingPasswordChange > 0 && (
            <p className="mt-4 text-xs text-slate-600">
              {data.staff.pendingPasswordChange} personne(s) n&apos;ont pas encore remplacé leur mot de passe provisoire.
            </p>
          )}
          {canManageUsers && (
            <Link href="/admin/utilisateurs/nouveau" className="mt-4 inline-block text-sm font-semibold text-brand-700">
              + Créer un compte
            </Link>
          )}
        </Card>
        <Card className="lg:col-span-2">
          <CardTitle action={<Link href="/admin/historique" className="text-sm font-medium text-brand-700">Tout voir</Link>}>
            Activité récente
          </CardTitle>
          {data.activity.recent.length === 0 ? (
            <EmptyState title="Aucune action enregistrée" />
          ) : (
            <AuditList entries={data.activity.recent} timezone={timezone} />
          )}
        </Card>
      </div>
    </>
  );
}

function Platform({ data, timezone }: { data: PlatformDashboard; timezone: string }) {
  const r = data.organizations.RESTAURANT;
  const s = data.organizations.SUPPLIER;
  return (
    <>
      <PageHeader title="Tableau de bord" description="Administration de la plateforme RestoStock" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Restaurants actifs" value={r.ACTIVE} hint={`${r.SUSPENDED} suspendu(s)`} />
        <StatCard label="Fournisseurs actifs" value={s.ACTIVE} hint={`${s.SUSPENDED} suspendu(s)`} />
        <StatCard label="Fournisseurs à valider" value={s.PENDING} />
        <StatCard label="Échecs de connexion" value={data.security.failedLogins24h} hint="Dernières 24 h, toute la plateforme" />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardTitle
            action={
              <Link href="/admin/organisations?type=SUPPLIER&status=PENDING" className="text-sm font-medium text-brand-700">
                Tout voir
              </Link>
            }
          >
            Fournisseurs en attente
          </CardTitle>
          {data.pendingSuppliers.length === 0 ? (
            <p className="text-sm text-slate-600">Aucun fournisseur en attente de validation.</p>
          ) : (
            <ul className="space-y-3">
              {data.pendingSuppliers.map((o) => (
                <li key={o.id}>
                  <Link href={`/admin/organisations/${o.id}`} className="block rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium">{o.name}</span>
                      <Badge tone="warning">En attente</Badge>
                    </span>
                    <span className="text-xs text-slate-600">
                      {o.activity ?? "Activité non précisée"} · depuis le {formatDate(o.createdAt, timezone)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-slate-600">{data.accounts.activeOwners} responsable(s) d&apos;organisation actif(s).</p>
        </Card>
        <Card className="lg:col-span-2">
          <CardTitle action={<Link href="/admin/historique" className="text-sm font-medium text-brand-700">Tout voir</Link>}>
            Vos dernières actions
          </CardTitle>
          {data.activity.recent.length === 0 ? (
            <EmptyState title="Aucune action enregistrée" />
          ) : (
            <AuditList entries={data.activity.recent} timezone={timezone} />
          )}
        </Card>
      </div>
    </>
  );
}
