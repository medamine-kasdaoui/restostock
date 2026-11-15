"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GROUP_LABELS, type NavItem } from "@/lib/navigation";
import { Icon } from "../ui/Icon";

/** Lien actif : correspondance exacte pour /admin, par prefixe pour les sous-pages. */
function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Decoupe la liste en blocs consecutifs de meme groupe (pour afficher les titres de section). */
function sections(items: NavItem[]) {
  const out: { group: NavItem["group"]; items: NavItem[] }[] = [];
  for (const item of items) {
    const last = out.at(-1);
    if (last && last.group === item.group) last.items.push(item);
    else out.push({ group: item.group, items: [item] });
  }
  return out;
}

function NavList({ items, pathname, onNavigate }: { items: NavItem[]; pathname: string; onNavigate?: () => void }) {
  return (
    <>
      {sections(items).map((section, i) => (
        <div key={`${section.group}-${i}`} className={i > 0 ? "mt-4 border-t border-slate-100 pt-4" : ""}>
          {GROUP_LABELS[section.group] && (
            <p className="mb-1 px-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">{GROUP_LABELS[section.group]}</p>
          )}
          <ul className="space-y-1">
            {section.items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                      active ? "bg-brand-50 text-brand-800" : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <Icon name={item.icon} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}

/** Barre laterale (ordinateur). Composant client car il lit l'URL courante (usePathname). */
export function SideNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigation principale">
      <NavList items={items} pathname={pathname} />
    </nav>
  );
}

const BAR_SLOTS = 5;

/**
 * Barre du bas (telephone). Au-dela de 5 entrees, les 4 premieres restent visibles
 * et un bouton "Plus" ouvre la liste complete (tous les modules et l'administration).
 */
export function BottomNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const overflow = items.length > BAR_SLOTS;
  const visible = overflow ? items.slice(0, BAR_SLOTS - 1) : items;
  const moreActive = overflow && !visible.some((i) => isActive(pathname, i.href));

  // Echap ferme le panneau ; le focus va sur le panneau a l'ouverture (clavier, lecteur d'ecran).
  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const tab = (active: boolean) =>
    `flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium ${
      active ? "text-brand-700" : "text-slate-600"
    }`;

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Fermer le menu" className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Toutes les rubriques"
            className="absolute inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-2xl bg-white p-4 pb-[calc(5rem+env(safe-area-inset-bottom))] outline-none"
          >
            <NavList items={items} pathname={pathname} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="flex">
          {visible.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href} className="flex-1">
                <Link href={item.href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={tab(active)}>
                  <Icon name={item.icon} className="h-6 w-6" />
                  <span className="max-w-full truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
          {overflow && (
            <li className="flex-1">
              <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={tab(open || moreActive)}>
                <Icon name="menu" className="h-6 w-6" />
                <span>Plus</span>
              </button>
            </li>
          )}
        </ul>
      </nav>
    </>
  );
}
