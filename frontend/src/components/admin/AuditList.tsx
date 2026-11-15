import { AUDIT_ACTION_LABELS, FIELD_LABELS, ROLE_LABELS } from "@/lib/labels";
import { formatDateTime } from "@/lib/format";
import type { AuditEntry } from "@/lib/types";

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "oui" : "non";
  if (typeof value === "object") return JSON.stringify(value);
  return ROLE_LABELS[String(value)] ?? String(value);
}

/** Detail d'une ligne : affiche "champ : avant -> apres" quand c'est une modification. */
function Details({ details }: { details: Record<string, unknown> }) {
  return (
    <ul className="mt-2 space-y-1 text-xs text-slate-700">
      {Object.entries(details).map(([key, value]) => {
        const label = FIELD_LABELS[key] ?? key;
        if (value && typeof value === "object" && "before" in value && "after" in value) {
          const v = value as { before: unknown; after: unknown };
          return (
            <li key={key}>
              <span className="font-medium">{label}</span> : {show(v.before)} → {show(v.after)}
            </li>
          );
        }
        return (
          <li key={key}>
            <span className="font-medium">{label}</span> : {show(value)}
          </li>
        );
      })}
    </ul>
  );
}

export function AuditList({ entries, timezone }: { entries: AuditEntry[]; timezone: string }) {
  return (
    <ol className="divide-y divide-slate-100">
      {entries.map((e) => (
        <li key={e.id} className="py-3">
          <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
            <p className="text-sm font-semibold text-slate-900">{AUDIT_ACTION_LABELS[e.action] ?? e.action}</p>
            <time dateTime={e.createdAt} className="text-xs text-slate-500">
              {formatDateTime(e.createdAt, timezone)}
            </time>
          </div>
          <p className="text-sm text-slate-700">
            {e.actorName ?? "Système"}
            {e.actorRole && <span className="text-slate-500"> ({ROLE_LABELS[e.actorRole] ?? e.actorRole})</span>}
            {e.targetLabel && (
              <>
                {" "}
                → <span className="break-all">{e.targetLabel}</span>
              </>
            )}
          </p>
          {e.details && Object.keys(e.details).length > 0 && (
            <details className="group">
              <summary className="mt-1 cursor-pointer text-xs font-medium text-brand-700">Voir le détail</summary>
              <Details details={e.details} />
            </details>
          )}
        </li>
      ))}
    </ol>
  );
}
