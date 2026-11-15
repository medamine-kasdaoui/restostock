"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { clientLogout } from "@/lib/client-logout";
import type { MeResponse } from "@/lib/types";
import { clientNavItems, isClientActive } from "./client-nav";
import { GlyphIcon } from "./GlyphIcon";

/**
 * Barre de navigation fixe en bas d'ecran, presente sur TOUS les ecrans
 * client : espace (commandes, reservations, compte), reservation et menu.
 * « Plus » ouvre un tiroir avec le reste des entrees — ou les liens de
 * connexion pour un visiteur non connecte.
 */
export function ClientBottomNav({ menuHref = "/m/lejasmin", queueHref = null, me = null }: { menuHref?: string; queueHref?: string | null; me?: MeResponse | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  // Un compte d'equipe n'a rien a faire dans la navigation client.
  if (me && me.user.accountType !== "CLIENT") return null;

  const visitor = me === null;
  const items = clientNavItems(menuHref, queueHref);
  const bottom = items.slice(0, 4);
  const overflow = items.slice(4);
  const active = (href: string) => isClientActive(pathname, href);

  async function logout() {
    setLoggingOut(true);
    await clientLogout();
  }

  const linkClass = (isActive: boolean) =>
    `flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm font-medium ${
      isActive ? "bg-brand-100 text-brand-800" : "text-slate-700 hover:bg-slate-100"
    }`;

  return (
    <nav aria-label="Navigation rapide" className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
      {open && (
        <div className="absolute inset-x-0 bottom-full border-t border-slate-100 bg-white shadow-[0_-10px_30px_rgba(15,23,42,0.12)]">
          <ul className="mx-auto max-w-6xl px-3 py-2">
            {visitor ? (
              <>
                {queueHref && <li><Link href={queueHref} className={linkClass(false)}><GlyphIcon name="list" className="h-5 w-5" />Rejoindre la file</Link></li>}
                <li>
                  <Link href="/client/connexion" className={linkClass(false)}>
                    <GlyphIcon name="account" className="h-5 w-5" />
                    Se connecter
                  </Link>
                </li>
                <li>
                  <Link href="/client/inscription" className={linkClass(false)}>
                    <GlyphIcon name="receipt" className="h-5 w-5" />
                    Créer un compte
                  </Link>
                </li>
              </>
            ) : (
              <>
                {overflow.map((item) => (
                  <li key={item.href}>
                    <Link href={item.href} aria-current={active(item.href) ? "page" : undefined} className={linkClass(active(item.href))}>
                      <GlyphIcon name={item.glyph} className="h-5 w-5" />
                      {item.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    onClick={logout}
                    disabled={loggingOut}
                    className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                  >
                    <GlyphIcon name="logout" className="h-5 w-5" />
                    {loggingOut ? "Déconnexion…" : "Se déconnecter"}
                  </button>
                </li>
              </>
            )}
          </ul>
        </div>
      )}

      <ul className="flex">
        {bottom.map((item) => (
          <li key={item.href} className="flex-1">
            <Link
              href={item.href}
              aria-current={active(item.href) ? "page" : undefined}
              className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
                active(item.href) ? "text-brand-700" : "text-slate-600"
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
            className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
              open || (!visitor && overflow.some((i) => active(i.href))) ? "text-brand-700" : "text-slate-600"
            }`}
          >
            <GlyphIcon name={open ? "x" : "menu"} className="h-6 w-6" />
            <span>Plus</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
