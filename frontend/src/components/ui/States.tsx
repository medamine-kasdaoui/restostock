import type { ReactNode } from "react";
import { Icon } from "./Icon";

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
      <p className="font-semibold text-slate-800">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

type AlertTone = "error" | "success" | "info" | "warning";
const ALERT: Record<AlertTone, { box: string; icon: "x" | "check" | "alert" }> = {
  error: { box: "border-red-200 bg-red-50 text-red-900", icon: "x" },
  success: { box: "border-emerald-200 bg-emerald-50 text-emerald-900", icon: "check" },
  info: { box: "border-sky-200 bg-sky-50 text-sky-900", icon: "alert" },
  warning: { box: "border-amber-200 bg-amber-50 text-amber-900", icon: "alert" },
};

export function Alert({ tone = "info", children }: { tone?: AlertTone; children: ReactNode }) {
  const s = ALERT[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${s.box}`}>
      <Icon name={s.icon} className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-600">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** Page affichee quand le serveur refuse l'acces (403) ou quand la permission manque. */
export function Forbidden({ message }: { message?: string }) {
  return (
    <EmptyState
      title="Accès refusé"
      description={message ?? "Votre rôle ne permet pas d'accéder à cette page. Contactez votre responsable si vous pensez que c'est une erreur."}
    />
  );
}
