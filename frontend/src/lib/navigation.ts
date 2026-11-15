import { MODULES, type ModuleIcon } from "./modules";
import { Permission } from "./permissions";

export type NavIcon = ModuleIcon | "dashboard" | "users" | "building" | "history" | "settings" | "home" | "account";

export type NavGroup = "principal" | "modules" | "administration";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  group: NavGroup;
  /** Visible si la personne a AU MOINS UNE de ces permissions (affichage uniquement). */
  anyOf?: Permission[];
}

/**
 * Menu commun de l'App Shell. Les modules des coequipiers viennent de modules.ts :
 * inutile de les ajouter ici.
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/accueil", label: "Accueil", icon: "home", group: "principal" },
  ...MODULES.map((m) => ({ href: m.href, label: m.title, icon: m.icon, group: "modules" as const, anyOf: m.anyOf })),
  { href: "/admin", label: "Tableau de bord", icon: "dashboard", group: "administration", anyOf: [Permission.DASHBOARD_VIEW] },
  { href: "/admin/utilisateurs", label: "Utilisateurs", icon: "users", group: "administration", anyOf: [Permission.USERS_READ] },
  { href: "/admin/inscriptions", label: "Inscriptions", icon: "users", group: "administration", anyOf: [Permission.ORGANIZATIONS_MANAGE] },
  { href: "/admin/organisations", label: "Organisations", icon: "building", group: "administration", anyOf: [Permission.ORGANIZATIONS_MANAGE] },
  { href: "/admin/historique", label: "Historique", icon: "history", group: "administration", anyOf: [Permission.AUDIT_READ] },
  { href: "/admin/parametres", label: "Paramètres", icon: "settings", group: "administration", anyOf: [Permission.SETTINGS_UPDATE] },
  { href: "/compte", label: "Mon compte", icon: "account", group: "principal" },
];

export function navFor(permissions: string[]): NavItem[] {
  return NAV_ITEMS.filter((i) => !i.anyOf || i.anyOf.some((p) => permissions.includes(p)));
}

export const GROUP_LABELS: Record<NavGroup, string | null> = {
  principal: null,
  modules: "Modules",
  administration: "Administration",
};
