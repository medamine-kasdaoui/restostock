import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmployeeActions } from "@/components/admin/EmployeeActions";
import { OrganizationStatusActions } from "@/components/admin/OrganizationStatusActions";
import { AddOwnerForm } from "@/components/forms/AddOwnerForm";
import { OrganizationForm } from "@/components/forms/OrganizationForm";
import { Badge, statusTone } from "@/components/ui/Badge";
import { LinkButton } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Alert, Forbidden, PageHeader } from "@/components/ui/States";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDateTime } from "@/lib/format";
import { MEMBERSHIP_STATUS_LABELS, ORGANIZATION_STATUS_LABELS, ORGANIZATION_TYPE_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { can, Permission } from "@/lib/permissions";
import type { Organization } from "@/lib/types";

export const metadata: Metadata = { title: "Organisation" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function OrganizationPage({ params, searchParams }: PageProps<"/admin/organisations/[id]">) {
  const me = await requireMe();
  if (!can(me.user, Permission.ORGANIZATIONS_MANAGE)) return <Forbidden />;
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const org = await apiGet<Organization>(`/organizations/${id}`);
  if (!org) notFound();
  const { cree } = await searchParams;
  const ownerLabel = org.type === "RESTAURANT" ? "Patron" : "Fournisseur";

  return (
    <>
      <PageHeader
        title={org.name}
        description={`${ORGANIZATION_TYPE_LABELS[org.type]}${org.activity ? ` · ${org.activity}` : ""}`}
        actions={<LinkButton href="/admin/organisations" variant="secondary">Retour</LinkButton>}
      />
      {cree && (
        <div className="mb-4">
          <Alert tone="success">
            Organisation créée. {org.status === "PENDING" ? "Elle reste en attente jusqu'à son activation. " : ""}
            Transmettez le mot de passe provisoire au responsable.
          </Alert>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <OrganizationForm organization={org} />
          <Card>
            <CardTitle>Comptes {ownerLabel.toLowerCase()}</CardTitle>
            <p className="mb-4 text-sm text-slate-600">
              Seuls les comptes principaux sont visibles ici : les employés d&apos;un restaurant sont gérés par son patron.
            </p>
            <ul className="space-y-3">
              {(org.owners ?? []).map((o) => (
                <li key={o.membershipId} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{o.firstName} {o.lastName}</p>
                      <p className="truncate text-sm text-slate-600">{o.email}</p>
                      <p className="text-xs text-slate-500">
                        Dernière connexion : {o.lastLoginAt ? formatDateTime(o.lastLoginAt, me.timezone) : "jamais"}
                      </p>
                    </div>
                    <Badge tone={statusTone(o.status)}>{MEMBERSHIP_STATUS_LABELS[o.status]}</Badge>
                  </div>
                  <div className="mt-3">
                    <EmployeeActions employee={o} basePath={`/organizations/${org.id}/owners/${o.membershipId}`} allowRevoke={false} />
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4">
              <AddOwnerForm organizationId={org.id} roleLabel={ownerLabel} />
            </div>
          </Card>
        </div>
        <div className="space-y-4">
          {org.supplierProfile && (
            <Card>
              <CardTitle>Profil fournisseur</CardTitle>
              <dl className="space-y-3 text-sm">
                <div>
                  <dt className="text-slate-600">Zones desservies</dt>
                  <dd className="font-medium">{org.supplierProfile.deliveryZones}</dd>
                </div>
                <div>
                  <dt className="text-slate-600">Modes de paiement acceptés</dt>
                  <dd className="font-medium">{org.supplierProfile.paymentMethods.map((m) => PAYMENT_METHOD_LABELS[m]).join(", ")}</dd>
                </div>
              </dl>
            </Card>
          )}
          <Card className="h-fit">
            <CardTitle>Statut</CardTitle>
            <p className="mb-2"><Badge tone={statusTone(org.status)}>{ORGANIZATION_STATUS_LABELS[org.status]}</Badge></p>
            {org.statusReason && <p className="mb-4 text-sm text-slate-700">Motif : {org.statusReason}</p>}
            {org.status === "PENDING" && (
              <p className="mb-4 text-sm text-slate-700">
                Vérifiez le profil et le compte du responsable avant de valider : le fournisseur ne peut pas se connecter
                tant que l&apos;organisation est en attente.
              </p>
            )}
            <OrganizationStatusActions organization={org} />
          </Card>
        </div>
      </div>
    </>
  );
}
