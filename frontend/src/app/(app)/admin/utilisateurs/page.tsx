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
import { formatDateTime, pageParam, param, toQuery } from "@/lib/format";
import { MEMBERSHIP_STATUS_LABELS, ROLE_LABELS } from "@/lib/labels";
import { can, Permission } from "@/lib/permissions";
import type { Employee, Page } from "@/lib/types";

export const metadata: Metadata = { title: "Utilisateurs" };

export default async function UsersPage({ searchParams }: PageProps<"/admin/utilisateurs">) {
  const me = await requireMe();
  if (!can(me.user, Permission.USERS_READ)) return <Forbidden />;

  const sp = await searchParams;
  const filters = { search: param(sp.search), role: param(sp.role), status: param(sp.status) };
  const page = pageParam(sp.page);
  const data = await apiGet<Page<Employee>>(`/users${toQuery({ ...filters, page, pageSize: 20 })}`);
  if (!data) return <Forbidden />;
  const canManage = can(me.user, Permission.USERS_MANAGE);
  const filtered = Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader
        title="Utilisateurs"
        description="Comptes de votre restaurant, rôles et accès."
        actions={
          canManage && (
            <LinkButton href="/admin/utilisateurs/nouveau">
              <Icon name="plus" className="h-4 w-4" /> Nouveau compte
            </LinkButton>
          )
        }
      />

      {/* next/form : formulaire GET qui met a jour l'URL sans recharger toute la page. */}
      <Form action="/admin/utilisateurs" className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <label className="sr-only" htmlFor="search">Rechercher</label>
        <input id="search" name="search" defaultValue={filters.search} placeholder="Nom ou e-mail…" className={inputClass} />
        <label className="sr-only" htmlFor="role">Rôle</label>
        <select id="role" name="role" defaultValue={filters.role ?? ""} className={inputClass}>
          <option value="">Tous les rôles</option>
          {["PATRON", "CHEF", "CAISSIER", "LIVREUR", "PERSONNEL"].map((r) => (
            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="status">Statut</label>
        <select id="status" name="status" defaultValue={filters.status ?? ""} className={inputClass}>
          <option value="">Tous les statuts</option>
          <option value="ACTIVE">Actifs</option>
          <option value="SUSPENDED">Désactivés</option>
        </select>
        <Button type="submit" variant="secondary">
          <Icon name="search" className="h-4 w-4" /> Filtrer
        </Button>
      </Form>

      {data.items.length === 0 ? (
        filtered ? (
          <EmptyState title="Aucun compte ne correspond à ces filtres" action={<LinkButton href="/admin/utilisateurs" variant="secondary">Effacer les filtres</LinkButton>} />
        ) : (
          <EmptyState
            title="Aucun employé pour le moment"
            description="Créez les comptes de votre chef, de vos caissiers et de vos livreurs."
            action={canManage && <LinkButton href="/admin/utilisateurs/nouveau">Créer un compte</LinkButton>}
          />
        )
      ) : (
        <>
          {/* Telephone : cartes empilees. Ordinateur (md:) : tableau. */}
          <ul className="space-y-2 md:hidden">
            {data.items.map((u) => (
              <li key={u.membershipId}>
                <Link href={`/admin/utilisateurs/${u.membershipId}`} className="block rounded-xl border border-slate-200 bg-white p-4 active:bg-slate-50">
                  <span className="flex items-start justify-between gap-2">
                    <span className="font-semibold">{u.firstName} {u.lastName}</span>
                    <Badge tone={statusTone(u.status)}>{MEMBERSHIP_STATUS_LABELS[u.status]}</Badge>
                  </span>
                  <span className="mt-1 block truncate text-sm text-slate-600">{u.email}</span>
                  <span className="mt-1 block text-sm text-slate-700">{u.roleLabel}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Nom</th>
                  <th scope="col" className="px-4 py-3 font-medium">E-mail</th>
                  <th scope="col" className="px-4 py-3 font-medium">Rôle</th>
                  <th scope="col" className="px-4 py-3 font-medium">Statut</th>
                  <th scope="col" className="px-4 py-3 font-medium">Dernière connexion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((u) => (
                  <tr key={u.membershipId} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <Link href={`/admin/utilisateurs/${u.membershipId}`} className="font-medium text-brand-800 hover:underline">
                        {u.firstName} {u.lastName}
                      </Link>
                      {u.userId === me.user.userId && <span className="ml-2 text-xs text-slate-500">(vous)</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{u.email}</td>
                    <td className="px-4 py-3">{u.roleLabel}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(u.status)}>{MEMBERSHIP_STATUS_LABELS[u.status]}</Badge></td>
                    <td className="px-4 py-3 text-slate-600">{u.lastLoginAt ? formatDateTime(u.lastLoginAt, me.timezone) : "Jamais"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/utilisateurs" params={filters} />
        </>
      )}
    </>
  );
}
