import type { Glyph } from "./GlyphIcon";

export interface ClientNavItem {
  href: string;
  label: string;
  glyph: Glyph;
}

/**
 * Liste complete de la navigation client, partagee par l'en-tete et la barre
 * du bas fixe (barre = 4 premieres entrees, le reste vit dans « Plus »).
 */
export function clientNavItems(menuHref: string, queueHref?: string | null): ClientNavItem[] {
  return [
    { href: "/client", label: "Accueil", glyph: "home" },
    { href: menuHref, label: "Menu", glyph: "store" },
    { href: `${menuHref}?commander=1`, label: "Commander", glyph: "cart" },
    { href: "/reserver", label: "Réserver une table", glyph: "calendar" },
    ...(queueHref ? [{ href: queueHref, label: "Rejoindre la file", glyph: "list" as const }] : []),
    { href: "/client/commandes", label: "Mes commandes", glyph: "receipt" },
    { href: "/client/reservations", label: "Mes réservations", glyph: "list" },
    { href: "/client/file-attente", label: "Mes passages en file", glyph: "list" },
    { href: "/client/compte", label: "Mon compte", glyph: "account" },
  ];
}

/** Item actif selon l'URL courante (les query strings sont ignorees). */
export function isClientActive(pathname: string, href: string): boolean {
  const clean = href.split("?")[0];
  return pathname === clean || (clean !== "/client" && pathname.startsWith(`${clean}/`));
}
