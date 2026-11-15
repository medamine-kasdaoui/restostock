import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Badge, statusTone } from "@/components/ui/Badge";
import { Button, LinkButton } from "@/components/ui/Button";
import { inputClass } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, Forbidden, PageHeader } from "@/components/ui/States";
import { apiGet, requireMe } from "@/lib/api-server";
import { formatDate, pageParam, param, toQuery } from "@/lib/format";
import { ORGANIZATION_STATUS_LABELS, ORGANIZATION_TYPE_LABELS } from "@/lib/labels";
import { can, Permission } from "@/lib/permissions";
import type { Organization, Page } from "@/lib/types";

export const metadata: Metadata = { title: "Organisations" };

export default async function OrganizationsPage({ searchParams }: PageProps<"/admin/organisations">) {
  const me = await requireMe();
  if (!can(me.user, Permission.ORGANIZATIONS_MANAGE)) return <Forbidden />;
  const sp = await searchParams;
  const filters = { search: param(sp.search), type: param(sp.type), status: param(sp.status) };
  const data = await apiGet<Page<Organization>>(`/organizations${toQuery({ ...filters, page: pageParam(sp.page), pageSize: 20 })}`);
  if (!data) return <Forbidden />;

  return (
    <>
      <PageHeader
        title="Organisations"
        description="Restaurants et fournisseurs de la plateforme, et leurs comptes principaux."
        actions={<LinkButton href="/admin/organisations/nouvelle"><Icon name="plus" className="h-4 w-4" /> Nouvelle organisation</LinkButton>}
      />
      <Form action="/admin/organisations" className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <label className="sr-only" htmlFor="search">Rechercher</label>
        <input id="search" name="search" defaultValue={filters.search} placeholder="Nom…" className={inputClass} />
        <label className="sr-only" htmlFor="type">Type</label>
        <select id="type" name="type" defaultValue={filters.type ?? ""} className={inputClass}>
          <option value="">Tous les types</option>
          <option value="RESTAURANT">Restaurants</option>
          <option value="SUPPLIER">Fournisseurs</option>
        </select>
        <label className="sr-only" htmlFor="status">Statut</label>
        <select id="status" name="status" defaultValue={filters.status ?? ""} className={inputClass}>
          <option value="">Tous les statuts</option>
          <option value="PENDING">En attente</option>
          <option value="REJECTED">Refusées</option>
          <option value="ACTIVE">Actives</option>
          <option value="SUSPENDED">Suspendues</option>
        </select>
        <Button type="submit" variant="secondary"><Icon name="search" className="h-4 w-4" /> Filtrer</Button>
      </Form>

      {data.items.length === 0 ? (
        <EmptyState
          title={Object.values(filters).some(Boolean) ? "Aucune organisation ne correspond à ces filtres" : "Aucune organisation"}
          action={<LinkButton href="/admin/organisations" variant="secondary">Effacer les filtres</LinkButton>}
        />
      ) : (
        <>
          <ul className="grid gap-3 md:grid-cols-2">
            {data.items.map((o) => (
              <li key={o.id}>
                <Link href={`/admin/organisations/${o.id}`} className="block h-full rounded-xl border border-slate-200 bg-white p-4 hover:border-brand-500">
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold">{o.name}</span>
                    <Badge tone={statusTone(o.status)}>{ORGANIZATION_STATUS_LABELS[o.status]}</Badge>
                  </span>
                  <span className="mt-1 block text-sm text-slate-600">
                    {ORGANIZATION_TYPE_LABELS[o.type]}
                    {o.activity ? ` · ${o.activity}` : ""} · {o.ownersCount ?? 0} responsable(s)
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">Créée le {formatDate(o.createdAt, me.timezone)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/organisations" params={filters} />
        </>
      )}
    </>
  );
}
