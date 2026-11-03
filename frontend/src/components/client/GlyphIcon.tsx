import { Icon } from "../ui/Icon";

/**
 * Icones de l'espace client, dessinees au trait (aucune bibliotheque externe).
 * Partagees par l'en-tete et la barre du bas.
 */
export const STROKE_PATHS = {
  calendar: "M7 3v3M17 3v3M4 9h16M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z",
  receipt: "M6 3h12v18l-2.4-1.6L13.2 21l-2.4-1.6L8.4 21 6 19.4V3Zm3 5h6M9 12h6",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  menu: "M4 6h16M4 12h16M4 18h16",
  bell: "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  chevronDown: "m6 9 6 6 6-6",
  chevronRight: "m9 6 6 6-6 6",
} as const;

export type Glyph = keyof typeof STROKE_PATHS | "home" | "store" | "cart" | "account" | "logout" | "x";

export function GlyphIcon({ name, className = "h-5 w-5" }: { name: Glyph; className?: string }) {
  if (name in STROKE_PATHS) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
        <path d={STROKE_PATHS[name as keyof typeof STROKE_PATHS]} />
      </svg>
    );
  }
  return <Icon name={name as "home" | "store" | "cart" | "account" | "logout" | "x"} className={className} />;
}
