import { Permission } from "./permissions";

export type NavIcon = "dashboard" | "users" | "building" | "history" | "settings" | "home" | "account";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  /** Element visible seulement avec cette permission (affichage uniquement). */
  permission?: Permission;
  /** Masque l'element quand la personne a deja le tableau de bord. */
  hideIfDashboard?: boolean;
}

/**
 * Menu commun de l'App Shell. Coequipiers : ajoutez vos entrees ici
 * (ex. { href: "/stock", label: "Stock", icon: ..., permission: Permission.STOCK_READ }).
 * Sur mobile, au-dela de 5 entrees, prevoir un menu "Plus".
 */
export const NAV_ITEMS: NavItem[] = [
  { href: "/accueil", label: "Accueil", icon: "home", hideIfDashboard: true },
  { href: "/admin", label: "Tableau de bord", icon: "dashboard", permission: Permission.DASHBOARD_VIEW },
  { href: "/admin/utilisateurs", label: "Utilisateurs", icon: "users", permission: Permission.USERS_READ },
  { href: "/admin/organisations", label: "Organisations", icon: "building", permission: Permission.ORGANIZATIONS_MANAGE },
  { href: "/admin/historique", label: "Historique", icon: "history", permission: Permission.AUDIT_READ },
  { href: "/admin/parametres", label: "Paramètres", icon: "settings", permission: Permission.SETTINGS_UPDATE },
  { href: "/compte", label: "Mon compte", icon: "account" },
];

export function navFor(permissions: string[]): NavItem[] {
  const hasDashboard = permissions.includes(Permission.DASHBOARD_VIEW);
  return NAV_ITEMS.filter(
    (i) => (!i.permission || permissions.includes(i.permission)) && !(i.hideIfDashboard && hasDashboard),
  );
}
