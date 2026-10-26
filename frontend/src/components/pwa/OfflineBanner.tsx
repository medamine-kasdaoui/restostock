"use client";

import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { Icon } from "../ui/Icon";

/** Bandeau visible sur toutes les pages quand la connexion est perdue. */
export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div role="status" className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-950">
      <Icon name="offline" className="h-4 w-4 shrink-0" />
      Mode hors ligne : les écrans consultés restent accessibles ; les changements compatibles sont gardés localement et synchronisés au retour du réseau.
    </div>
  );
}
