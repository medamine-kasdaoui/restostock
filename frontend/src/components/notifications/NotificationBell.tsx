"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import type { NotificationList } from "@/lib/types";

/**
 * Cloche du module Notifications (donnees REELLES, aucun compteur simule) :
 * - badge = nombre de non lus, rafraichi toutes les 30 s et a l'ouverture ;
 * - panneau : liste avec navigation vers la page concernee, marquage lu
 *   unitaire (au clic) ou global (« Tout lire »), etat vide honnete ;
 * - echec silencieux (hors ligne, session expiree) : on garde l'etat courant
 *   plutot que d'afficher une erreur dans l'en-tete.
 * Deux emplacements partagent ce composant : l'espace client (scope client,
 * API /client/notifications) et l'application d'equipe (scope staff,
 * API /notifications).
 */

const POLL_MS = 30_000;

const BELL_PATH = "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0";

const shortWhen = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function BellGlyph({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={BELL_PATH} />
    </svg>
  );
}

export function NotificationBell({
  scope,
  variant = "icon",
  align = "right",
}: {
  scope: "client" | "staff";
  /** icon = rond dans un en-tete ; row = bouton large (barre laterale). */
  variant?: "icon" | "row";
  /** Cote d'ouverture du panneau (la barre laterale s'ouvre vers la droite). */
  align?: "left" | "right";
}) {
  const base = scope === "client" ? "/client/notifications" : "/notifications";
  const [items, setItems] = useState<NotificationList["items"]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await api<NotificationList>(base);
      setItems(data.items);
      setUnread(data.unreadCount);
    } catch {
      // Hors ligne / session expiree : on conserve l'etat courant (jamais de faux compteur).
    }
  }, [base]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  // Fermeture du panneau : clic exterieur ou Echap.
  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function markRead(id: string) {
    try {
      await api(`${base}/read`, { method: "POST", body: { ids: [id] } });
      await refresh();
    } catch {
      // Lecture best effort : la navigation se fait quand meme.
    }
  }

  async function markAll() {
    try {
      await api(`${base}/read`, { method: "POST", body: {} });
      await refresh();
    } catch {
      // idem
    }
  }

  function toggle() {
    setOpen((v) => {
      if (!v) void refresh(); // toujours des donnees fraiches a l'ouverture
      return !v;
    });
  }

  const label = unread > 0 ? `Notifications (${unread} non lue${unread > 1 ? "s" : ""})` : "Notifications";
  const rowClass =
    "block w-full px-4 py-3 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50";

  return (
    <div className="relative" ref={rootRef}>
      {variant === "row" ? (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label={label}
          className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-brand-50"
        >
          <BellGlyph className="h-4 w-4" />
          <span className="flex-1 text-left">Notifications</span>
          {unread > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-700 px-1.5 text-[11px] font-bold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label={label}
          className="relative flex h-11 w-11 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-brand-50 hover:text-brand-700"
        >
          <BellGlyph className="h-5 w-5" />
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-white bg-red-500 px-0.5 text-[10px] font-bold leading-none text-white"
            >
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      )}

      {open && (
        <div
          className={`absolute top-full z-50 mt-2 w-72 sm:w-80 ${align === "right" ? "right-0" : "left-0"}`}
        >
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
              <p className="text-sm font-semibold text-slate-900">
                Notifications{unread > 0 ? ` (${unread})` : ""}
              </p>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={() => void markAll()}
                  className="text-xs font-semibold text-brand-700 hover:underline"
                >
                  Tout lire
                </button>
              )}
            </div>
            <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {items.length === 0 && (
                <li className="px-4 py-6 text-center text-sm text-slate-500">
                  Aucune notification pour le moment.
                </li>
              )}
              {items.map((item) => {
                const unreadNow = item.readAt === null;
                const content = (
                  <>
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${unreadNow ? "bg-brand-600" : "bg-transparent"}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm ${unreadNow ? "font-semibold text-slate-900" : "font-medium text-slate-700"}`}>
                        {item.title}
                      </span>
                      <span className="mt-0.5 block text-xs leading-snug text-slate-600">{item.body}</span>
                      <span className="mt-1 block text-[11px] text-slate-400">
                        {shortWhen.format(new Date(item.createdAt))}
                      </span>
                    </span>
                  </>
                );
                const className = `${rowClass} flex items-start gap-2 ${unreadNow ? "bg-brand-50/60" : ""}`;
                return (
                  <li key={item.id}>
                    {item.link ? (
                      <Link href={item.link} onClick={() => unreadNow && void markRead(item.id)} className={className}>
                        {content}
                      </Link>
                    ) : (
                      <button type="button" onClick={() => unreadNow && void markRead(item.id)} className={className}>
                        {content}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
