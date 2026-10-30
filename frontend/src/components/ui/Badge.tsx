import type { ReactNode } from "react";
import { Icon } from "./Icon";

type Tone = "success" | "warning" | "danger" | "neutral" | "info";

const TONES: Record<Tone, string> = {
  success: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  warning: "bg-amber-50 text-amber-900 ring-amber-200",
  danger: "bg-red-50 text-red-800 ring-red-200",
  neutral: "bg-slate-100 text-slate-700 ring-slate-200",
  info: "bg-sky-50 text-sky-800 ring-sky-200",
};

const ICONS: Partial<Record<Tone, "check" | "alert" | "x">> = { success: "check", warning: "alert", danger: "x" };

/** Un etat se lit au texte ET a l'icone, pas seulement a la couleur (exigence du cahier). */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  const icon = ICONS[tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>
      {icon && <Icon name={icon} className="h-3.5 w-3.5" />}
      {children}
    </span>
  );
}

export function statusTone(status: string): Tone {
  if (status === "ACTIVE") return "success";
  if (status === "PENDING") return "warning";
  if (status === "SUSPENDED" || status === "REJECTED") return "danger";
  return "neutral";
}
