import { RegistrationNotification } from "@/components/onboarding/RegistrationNotification";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import type { ReactNode } from "react";
import { navFor } from "@/lib/navigation";
import type { MeResponse } from "@/lib/types";
import { Logo } from "./Logo";
import { LogoutButton } from "./LogoutButton";
import { BottomNav, SideNav } from "./NavLinks";
import { OfflineSyncRuntime } from "@/components/pwa/OfflineSyncRuntime";
import { NativePushRuntime } from "@/components/pwa/NativePushRuntime";

/**
 * App Shell (chapitre 2) : structure fixe (en-tete + navigation) autour d'une
 * zone de contenu qui change d'une page a l'autre.
 * - Telephone (par defaut, "mobile-first") : en-tete compact + barre en bas.
 * - Ordinateur (lg:) : barre laterale a gauche.
 * Composant SERVEUR : il recoit l'utilisateur deja charge ; seuls les liens
 * (qui ont besoin de l'URL courante) sont des composants client.
 */
export function AppShell({ me, children }: { me: MeResponse; children: ReactNode }) {
  const items = navFor(me.user.permissions);
  const context = me.user.organizationName ?? "Plateforme RestoStock";
  return (
    // min-h-dvh : hauteur dynamique = la barre d'URL du navigateur mobile est
    // prise en compte (100vh la depasse et decouche le bas de l'ecran).
    <div className="min-h-dvh lg:flex">
      <OfflineSyncRuntime userId={me.user.userId} organizationId={me.user.organizationId} />
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white p-4 lg:flex lg:sticky lg:top-0 lg:h-dvh">
        <Logo />
        <div className="mt-6 rounded-lg bg-slate-50 p-3">
          <p className="truncate text-sm font-semibold text-slate-900">{context}</p>
          <p className="truncate text-xs text-slate-600">
            {me.user.firstName} {me.user.lastName} · {me.user.roleLabel}
          </p>
        </div>
        {me.user.isPlatformAdmin && <div className="mt-4"><RegistrationNotification /></div>}
        {/* Module notifications (equipe) : commandes, reservations, alertes de stock... */}
        <div className="mt-4">
          <NotificationBell scope="staff" variant="row" align="left" />
        </div>
        <div className="mt-4 -mx-1 flex-1 overflow-y-auto px-1">
          <SideNav items={items} />
        </div>
        <LogoutButton />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur lg:hidden">
          <Logo compact />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">{context}</p>
            <p className="truncate text-xs text-slate-600">{me.user.roleLabel}</p>
          </div>
          <NotificationBell scope="staff" />
          {me.user.isPlatformAdmin && <RegistrationNotification />}
        </header>
        {/* pb-24 : laisse la place a la barre du bas sur telephone. */}
        <main id="contenu" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-8">
          <NativePushRuntime key={me.user.userId} />
          {children}
        </main>
      </div>

      <BottomNav items={items} />
    </div>
  );
}
