"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * Sous-navigation du module 2. Navigation pure (aucun donnee) : chaque onglet
 * pointe vers une page reelle, protoguee par le layout (app) et le backend.
 */
const TABS = [
  { href: "/stock", label: "Tableau de bord" },
  { href: "/stock/ingredients", label: "Ingrédients" },
  { href: "/stock/mouvements", label: "Mouvements" },
  { href: "/stock/lots", label: "Lots" },
  { href: "/stock/scans", label: "Scans" },
  { href: "/stock/inventaires", label: "Inventaires" },
  { href: "/stock/alertes", label: "Alertes" },
  { href: "/stock/categories", label: "Catégories" },
];

export function StockNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Sections du module Inventaire" className="mb-5 -mx-1 overflow-x-auto">
      <ul className="flex min-w-max gap-1 px-1">
        {TABS.map((t) => {
          // Exact pour le tableau de bord, prefixe pour les sous-pages.
          const active = t.href === "/stock" ? pathname === "/stock" : pathname.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium whitespace-nowrap ${
                  active
                    ? "bg-brand-700 text-white"
                    : "text-slate-700 hover:bg-slate-100 active:bg-slate-200"
                }`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
