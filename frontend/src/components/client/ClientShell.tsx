"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/api-client";
import { clearPrivateOfflineCache } from "@/lib/pwa-cache";
import { clearOfflineScope } from "@/lib/offline-outbox";
import type { MeResponse } from "@/lib/types";
import { Icon } from "../ui/Icon";

/**
 * Coquille de l'espace client : en-tete avec la navigation complete (ordinateur)
 * et barre du bas (telephone). Meme langage visuel que l'app d'equipe
 * (brand-700, slate, min-h-11) pour rester coherent avec le design system.
 */

/** Icones propres a l'espace client, dessinees au trait (aucune bibliotheque externe). */
const STROKE_PATHS: Record<string, string> = {
  calendar: "M7 3v3M17 3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z",
  receipt: "M6 3h12v18l-2.4-1.6L13.2 21l-2.4-1.6L8.4 21 6 19.4V3Zm3 5h6M9 12h6",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  menu: "M4 6h16M4 12h16M4 18h16",
};

type Glyph = keyof typeof STROKE_PATHS | "home" | "store" | "cart" | "account" | "logout" | "menu" | "x";

function GlyphIcon({ name, className = "h-5 w-5" }: { name: Glyph; className?: string }) {
  if (name in STROKE_PATHS) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d={STROKE_PATHS[name]} />
      </svg>
    );
  }
  return <Icon name={name as "home" | "store" | "cart" | "account" | "logout" | "menu" | "x"} className={className} />;
}

interface ClientNavItem {
  href: string;
  label: string;
  glyph: Glyph;
}

export function ClientShell({ me, restaurantSlug, children }: { me: MeResponse; restaurantSlug: string | null; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const menuHref = restaurantSlug ? `/m/${restaurantSlug}` : "/m/lejasmin";
  const firstName = me.user.firstName;

  const items: ClientNavItem[] = [
    { href: "/client", label: "Accueil", glyph: "home" },
    { href: menuHref, label: "Menu", glyph: "store" },
    { href: `${menuHref}?commander=1`, label: "Commander", glyph: "cart" },
    { href: "/reserver", label: "Réserver une table", glyph: "calendar" },
    { href: "/client/commandes", label: "Mes commandes", glyph: "receipt" },
    { href: "/client/reservations", label: "Mes réservations", glyph: "list" },
    { href: "/client/compte", label: "Mon compte", glyph: "account" },
  ];

  // Barre du bas : 5 entrees, le reste (dont la deconnexion) vit dans « Plus ».
  const bottomItems = items.slice(0, 4);
  const overflowItems = items.slice(4);

  const isActive = (href: string) => {
    const clean = href.split("?")[0];
    return pathname === clean || (clean !== "/client" && pathname.startsWith(`${clean}/`));
  };

  async function logout() {
    setLoggingOut(true);
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      // Meme en cas d'echec reseau, on quitte l'interface ; la session expirera cote serveur.
    }
    await clearPrivateOfflineCache();
    clearOfflineScope();
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- vide la memoire de la page
    window.location.assign("/client/connexion?deconnecte=1");
  }

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="min-h-dvh bg-slate-50 pb-24 lg:pb-0">
      {/* En-tete */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 sm:px-6">
          <Link href="/client" className="flex items-center gap-2 font-bold text-brand-800" aria-label="Accueil de l'espace client">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-sm font-black text-white">R</span>
            <span className="hidden text-sm sm:inline">RestoStock</span>
          </Link>

          <nav aria-label="Navigation client" className="ml-2 hidden flex-1 items-center gap-1 lg:flex">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={`rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                  isActive(item.href) ? "bg-brand-50 text-brand-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <span className="hidden max-w-[12rem] truncate text-sm text-slate-600 sm:inline">
              Bonjour, <strong className="font-semibold text-slate-900">{firstName}</strong>
            </span>
            <button
              type="button"
              onClick={logout}
              disabled={loggingOut}
              className="hidden min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 lg:inline-flex"
            >
              <GlyphIcon name="logout" className="h-4 w-4" />
              {loggingOut ? "…" : "Déconnexion"}
            </button>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-label="Ouvrir le menu"
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 text-slate-700 lg:hidden"
            >
              <GlyphIcon name={open ? "x" : "menu"} />
            </button>
          </div>
        </div>

        {/* Panneau des petites tailles : toutes les entrees. */}
        {open && (
          <div className="border-t border-slate-100 bg-white lg:hidden">
            <div ref={panelRef} tabIndex={-1} className="mx-auto max-w-6xl px-4 py-3 outline-none sm:px-6">
              <ul className="grid gap-1">
                {items.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={isActive(item.href) ? "page" : undefined}
                      className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                        isActive(item.href) ? "bg-brand-50 text-brand-800" : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <GlyphIcon name={item.glyph} className="h-5 w-5" />
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={logout}
                disabled={loggingOut}
                className="mt-2 flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                <GlyphIcon name="logout" className="h-5 w-5" />
                {loggingOut ? "Déconnexion…" : "Se déconnecter"}
              </button>
            </div>
          </div>
        )}
      </header>

      <main id="contenu" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </main>

      {/* Barre du bas (telephone) */}
      <nav aria-label="Navigation rapide" className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="flex">
          {bottomItems.map((item) => (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium ${
                  isActive(item.href) ? "text-brand-700" : "text-slate-600"
                }`}
              >
                <GlyphIcon name={item.glyph} className="h-6 w-6" />
                <span className="max-w-full truncate">{item.label.replace("Réserver une table", "Réserver")}</span>
              </Link>
            </li>
          ))}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium ${
                open || overflowItems.some((i) => isActive(i.href)) ? "text-brand-700" : "text-slate-600"
              }`}
            >
              <GlyphIcon name={open ? "x" : "menu"} className="h-6 w-6" />
              <span>Plus</span>
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}
