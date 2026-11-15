import type { Metadata } from "next";
import Form from "next/form";
import { AuditList } from "@/components/admin/AuditList";
import { Button, LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { inputClass } from "@/components/ui/Field";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, Forbidden, PageHeader } from "@/components/ui/States";
import { apiGet, requireMe } from "@/lib/api-server";
import { pageParam, param, toQuery } from "@/lib/format";
import { AUDIT_ACTION_LABELS } from "@/lib/labels";
import { can, Permission } from "@/lib/permissions";
import type { AuditEntry, Page } from "@/lib/types";

export const metadata: Metadata = { title: "Historique" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Convertit une date du formulaire (jour local) en borne ISO ; "to" est inclusif (jusqu'au lendemain). */
function dayBound(value: string | undefined, end: boolean): string | undefined {
  if (!value || !DATE.test(value)) return undefined;
  const d = new Date(`${value}T00:00:00Z`);
  if (end) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
}

export default async function HistoryPage({ searchParams }: PageProps<"/admin/historique">) {
  const me = await requireMe();
  if (!can(me.user, Permission.AUDIT_READ)) return <Forbidden />;
  const sp = await searchParams;
  const filters = { action: param(sp.action), search: param(sp.search), from: param(sp.from), to: param(sp.to) };
  const data = await apiGet<Page<AuditEntry>>(
    `/audit${toQuery({
      action: filters.action,
      search: filters.search,
      from: dayBound(filters.from, false),
      to: dayBound(filters.to, true),
      page: pageParam(sp.page),
      pageSize: 25,
    })}`,
  );
  if (!data) return <Forbidden />;
  const filtered = Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader
        title="Historique des actions"
        description={
          me.user.isPlatformAdmin
            ? "Actions effectuées par les administrateurs techniques."
            : "Actions importantes réalisées dans votre organisation. Aucun mot de passe n'y est enregistré."
        }
      />
      <Form action="/admin/historique" className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto_auto]">
        <label className="sr-only" htmlFor="search">Rechercher</label>
        <input id="search" name="search" defaultValue={filters.search} placeholder="Auteur ou cible…" className={inputClass} />
        <label className="sr-only" htmlFor="action">Action</label>
        <select id="action" name="action" defaultValue={filters.action ?? ""} className={inputClass}>
          <option value="">Toutes les actions</option>
          {Object.entries(AUDIT_ACTION_LABELS).map(([code, label]) => (
            <option key={code} value={code}>{label}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          Du <input type="date" name="from" defaultValue={filters.from} className={inputClass} />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          au <input type="date" name="to" defaultValue={filters.to} className={inputClass} />
        </label>
        <Button type="submit" variant="secondary">Filtrer</Button>
      </Form>

      {data.items.length === 0 ? (
        <EmptyState
          title={filtered ? "Aucune action ne correspond à ces filtres" : "Aucune action enregistrée"}
          action={filtered && <LinkButton href="/admin/historique" variant="secondary">Effacer les filtres</LinkButton>}
        />
      ) : (
        <>
          <Card>
            <AuditList entries={data.items} timezone={me.timezone} />
          </Card>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/historique" params={filters} />
        </>
      )}
    </>
  );
}
