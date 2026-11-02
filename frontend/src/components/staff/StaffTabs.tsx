"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Onglets du module. L'onglet Equipe n'est propose qu'a ceux qui peuvent consulter toute l'equipe. */
export function StaffTabs({ canRead }: { canRead: boolean }) {
  const pathname = usePathname();
  const tabs = [
    { href: "/personnel", label: canRead ? "Tableau de bord" : "Mon espace" },
    { href: "/personnel/planning", label: "Planning" },
    { href: "/personnel/pointage", label: "Pointages" },
    { href: "/personnel/conges", label: "Congés" },
    ...(canRead ? [{ href: "/personnel/equipe", label: "Équipe" }] : []),
  ];
  return (
    <nav aria-label="Personnel et planning" className="mb-6 flex gap-2 overflow-x-auto pb-1">
      {tabs.map((t) => {
        const active = t.href === "/personnel" ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center rounded-lg border px-4 text-sm ${
              active ? "border-brand-700 bg-brand-50 font-semibold text-brand-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
