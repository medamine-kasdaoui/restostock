import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmployeeActions } from "@/components/admin/EmployeeActions";
import { EmployeeForm } from "@/components/forms/EmployeeForm";
import { Badge, statusTone } from "@/components/ui/Badge";
import { LinkButton } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Alert, Forbidden, PageHeader } from "@/components/ui/States";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDateTime } from "@/lib/format";
import { MEMBERSHIP_STATUS_LABELS, PERMISSION_LABELS } from "@/lib/labels";
import { can, Permission } from "@/lib/permissions";
import type { Employee } from "@/lib/types";

export const metadata: Metadata = { title: "Fiche utilisateur" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Route dynamique /admin/utilisateurs/[id] (chapitre 2). Next 16 : params est une Promise.
export default async function UserPage({ params, searchParams }: PageProps<"/admin/utilisateurs/[id]">) {
  const me = await requireMe();
  if (!can(me.user, Permission.USERS_READ)) return <Forbidden />;
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const user = await apiGet<Employee>(`/users/${id}`);
  if (!user) notFound();
  const { cree } = await searchParams;
  const editable = user.canManage && can(me.user, Permission.USERS_MANAGE);

  return (
    <>
      <PageHeader
        title={`${user.firstName} ${user.lastName}`}
        description={`${user.roleLabel} · ${user.email}`}
        actions={<LinkButton href="/admin/utilisateurs" variant="secondary">Retour</LinkButton>}
      />
      {cree && (
        <div className="mb-4">
          <Alert tone="success">
            Compte créé. Communiquez le mot de passe provisoire à la personne : elle devra le changer à sa première connexion.
          </Alert>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:order-2">
          <CardTitle>Accès</CardTitle>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600">Statut</dt>
              <dd><Badge tone={statusTone(user.status)}>{MEMBERSHIP_STATUS_LABELS[user.status]}</Badge></dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600">Sessions ouvertes</dt>
              <dd className="font-medium">{user.activeSessions ?? 0}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600">Dernière connexion</dt>
              <dd className="font-medium">{user.lastLoginAt ? formatDateTime(user.lastLoginAt, me.timezone) : "Jamais"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600">Mot de passe</dt>
              <dd className="font-medium">{user.mustChangePassword ? "Provisoire" : "Personnel"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600">Créé le</dt>
              <dd className="font-medium">{formatDateTime(user.createdAt, me.timezone)}</dd>
            </div>
          </dl>
          {editable && (
            <div className="mt-6 border-t border-slate-200 pt-4">
              <EmployeeActions employee={user} basePath={`/users/${user.membershipId}`} />
            </div>
          )}
        </Card>

        <div className="lg:col-span-2 lg:order-1">
          {editable ? (
            <EmployeeForm employee={user} />
          ) : (
            <Card>
              <CardTitle>Rôle et droits</CardTitle>
              <p className="text-sm">{user.roleLabel}</p>
              {user.delegations.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {user.delegations.map((d) => <li key={d}>{PERMISSION_LABELS[d] ?? d}</li>)}
                </ul>
              )}
              <p className="mt-4 text-sm text-slate-600">
                {user.userId === me.user.userId
                  ? "Vous ne pouvez pas modifier votre propre rôle ou statut."
                  : "Le compte d'un patron ne peut être modifié que par l'administrateur technique."}
              </p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
