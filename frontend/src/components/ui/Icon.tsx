import type { NavIcon } from "@/lib/navigation";

type IconName = NavIcon | "menu" | "logout" | "plus" | "search" | "check" | "alert" | "x" | "chevron" | "offline" | "key" | "eye" | "eyeOff";

const PATHS: Record<IconName, string> = {
  dashboard: "M3 13h8V3H3v10Zm0 8h8v-6H3v6Zm10 0h8V11h-8v10Zm0-18v6h8V3h-8Z",
  users: "M16 11a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-8 1a3 3 0 1 0-3-3 3 3 0 0 0 3 3Zm8 2c-2.7 0-8 1.3-8 4v2h16v-2c0-2.7-5.3-4-8-4Zm-8-.5C5.3 13.5 1 14.8 1 17v2h5v-1c0-1.6.8-2.9 2.3-3.9A9 9 0 0 0 8 13.5Z",
  building: "M4 21V5l8-3 8 3v16h-6v-5h-4v5H4Zm4-12h2V7H8v2Zm6 0h2V7h-2v2Zm-6 4h2v-2H8v2Zm6 0h2v-2h-2v2Z",
  history: "M13 3a9 9 0 0 0-9 9H1l4 4 4-4H6a7 7 0 1 1 2.05 4.95l-1.41 1.41A9 9 0 1 0 13 3Zm-1 5v5l4.25 2.52.77-1.28-3.52-2.09V8H12Z",
  settings: "M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.3 7.3 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.3 7.3 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.3 7.3 0 0 0 1.7 1L11 21h4l.4-2.9a7.3 7.3 0 0 0 1.7-1l2.5 1 2-3.5L19.4 13ZM13 15.5a3.5 3.5 0 1 1 3.5-3.5 3.5 3.5 0 0 1-3.5 3.5Z",
  home: "M12 3 2 12h3v8h6v-6h2v6h6v-8h3L12 3Z",
  account: "M12 12a5 5 0 1 0-5-5 5 5 0 0 0 5 5Zm0 2c-3.3 0-10 1.7-10 5v3h20v-3c0-3.3-6.7-5-10-5Z",
  box: "M21 7.5 12 2 3 7.5v9L12 22l9-5.5v-9ZM12 4.3l6.2 3.8L12 11.8 5.8 8.1 12 4.3ZM5 9.8l6 3.6v6.3l-6-3.6V9.8Zm8 9.9v-6.3l6-3.6v6.3l-6 3.6Z",
  chef: "M12 3a4 4 0 0 0-3.9 3.1A3.5 3.5 0 0 0 6 13v6a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-6a3.5 3.5 0 0 0-2.1-6.9A4 4 0 0 0 12 3Zm-4 12h8v3H8v-3Z",
  cart: "M7 18a2 2 0 1 0 2 2 2 2 0 0 0-2-2Zm10 0a2 2 0 1 0 2 2 2 2 0 0 0-2-2ZM5.2 4H2V2h4.6l.9 2H21l-3.6 8.5a2 2 0 0 1-1.8 1.2H8.1l-.9 1.6V16H19v2H5v-3.2L6.6 12 5.2 4Z",
  store: "M4 4h16l1 5a3 3 0 0 1-2 2.8V20H5v-8.2A3 3 0 0 1 3 9l1-5Zm3 9v5h4v-5H7Zm6 0v5h4v-5h-4Z",
  chart: "M3 3h2v16h16v2H3V3Zm4 10h3v4H7v-4Zm5-5h3v9h-3V8Zm5-3h3v12h-3V5Z",
  queue: "M4 4h16v16H4V4Zm4 4h8v2H8V8Zm0 4h8v2H8v-2Zm0 4h5v2H8v-2Z",
  chain: "M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7a5 5 0 0 0 0 10h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1ZM8 13h8v-2H8v2Zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4a5 5 0 0 0 0-10Z",
  menu: "M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z",
  logout: "M10 17v-3H3v-4h7V7l5 5-5 5Zm4-14h6a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-6v-2h5V5h-5V3Z",
  plus: "M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5Z",
  search: "M10 2a8 8 0 0 1 6.32 12.9l5.39 5.4-1.41 1.4-5.4-5.39A8 8 0 1 1 10 2Zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z",
  check: "M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z",
  alert: "M1 21h22L12 2 1 21Zm12-3h-2v-2h2v2Zm0-4h-2v-4h2v4Z",
  x: "M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7l-1.4-1.4L9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3 1.4 1.4Z",
  chevron: "M9 6l6 6-6 6-1.4-1.4L12.2 12 7.6 7.4 9 6Z",
  offline: "M2.3 3.7 3.7 2.3l18 18-1.4 1.4-3.4-3.4A9 9 0 0 1 12 20a9 9 0 0 1-8-4.9l1.8-.9A7 7 0 0 0 12 18a7 7 0 0 0 3.5-.9l-1.6-1.6a5 5 0 0 1-6.3-1.9l1.7-1a3 3 0 0 0 3 1.4L2.3 3.7ZM12 4a9 9 0 0 1 9 9l-2 .1A7 7 0 0 0 9.6 6.4L8 4.8A9 9 0 0 1 12 4Z",
  key: "M7 14a2 2 0 1 1 2-2 2 2 0 0 1-2 2Zm5.6-4A6 6 0 1 0 12.6 14H17v4h4v-4h2v-4H12.6Z",
  eye: "M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7Zm0 11a4 4 0 1 1 4-4 4 4 0 0 1-4 4Z",
  eyeOff: "M2 4.3 3.3 3 21 20.7 19.7 22l-3.2-3.2A10.7 10.7 0 0 1 12 19C6 19 2 12 2 12a18 18 0 0 1 4.2-4.9L2 4.3ZM12 5c6 0 10 7 10 7a18 18 0 0 1-2.8 3.6l-3.3-3.3A4 4 0 0 0 11.7 8L9.4 5.7A10 10 0 0 1 12 5Z",
};

/** Icones SVG en ligne : aucune bibliotheque externe, fonctionnent hors ligne. */
export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d={PATHS[name]} />
    </svg>
  );
}
