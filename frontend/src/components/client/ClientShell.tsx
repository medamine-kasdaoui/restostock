"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { clientLogout } from "@/lib/client-logout";
import type { MeResponse } from "@/lib/types";
import { ClientBottomNav } from "./ClientBottomNav";
import { clientNavItems, isClientActive } from "./client-nav";
import { GlyphIcon } from "./GlyphIcon";

/**
 * Coquille de l'espace client : en-tete (logo, notifications, avatar),
 * navigation complete sur grand ecran, tiroir « Plus » sur telephone et
 * BARRE DU BAS FIXE sur tous les ecrans client (espace, reservation, menu).
 * Thème vert de la maquette RestoStock.
 */

export function ClientShell({ me, restaurantSlug, children }: { me: MeResponse; restaurantSlug: string | null; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);

  const menuHref = restaurantSlug ? `/m/${restaurantSlug}` : "/m/lejasmin";
  const firstName = me.user.firstName;
  const items = clientNavItems(menuHref);

  const isActive = (href: string) => isClientActive(pathname, href);

  async function logout() {
    setLoggingOut(true);
    await clientLogout();
  }

  // Fermeture du panneau notifications : clic exterieur ou Echap.
  useEffect(() => {
    if (!bellOpen) return;
    const onDoc = (event: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) setBellOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setBellOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [bellOpen]);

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
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-sm font-black text-white shadow-sm">R</span>
            <span className="hidden text-sm sm:inline">RestoStock</span>
          </Link>

          <nav aria-label="Navigation client" className="ml-2 hidden flex-1 items-center gap-1 lg:flex">
            {items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={`rounded-lg px-2.5 py-2 text-sm font-medium transition-colors ${
                  isActive(item.href) ? "bg-brand-100 font-semibold text-brand-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            {/* Notifications (aucune pour l'instant : panneau d'etat vide) */}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={() => setBellOpen((v) => !v)}
                aria-expanded={bellOpen}
                aria-label="Notifications"
                className="flex h-11 w-11 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-brand-50 hover:text-brand-700"
              >
                <GlyphIcon name="bell" className="h-5 w-5" />
              </button>
              {bellOpen && (
                <div role="status" className="absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-lg">
                  <p className="font-semibold text-slate-900">Notifications</p>
                  <p className="mt-1 text-slate-500">Aucune notification pour le moment.</p>
                </div>
              )}
            </div>

            {/* Avatar + prenom */}
            <span className="flex items-center gap-2 rounded-full py-1 pl-1 pr-1 sm:pr-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white" aria-hidden="true">
                {firstName.charAt(0).toUpperCase()}
              </span>
              <span className="hidden text-sm font-semibold text-slate-800 sm:inline">{firstName}</span>
              <GlyphIcon name="chevronDown" className="hidden h-4 w-4 text-slate-400 sm:block" />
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
                        isActive(item.href) ? "bg-brand-100 text-brand-800" : "text-slate-700 hover:bg-slate-100"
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

      {/* Barre du bas fixe : presente sur tous les ecrans wraps par ce shell. */}
      <ClientBottomNav menuHref={menuHref} me={me} />
    </div>
  );
}
