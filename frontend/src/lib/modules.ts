import { Permission } from "./permissions";

export type ModuleIcon = "box" | "chef" | "cart" | "store" | "chart" | "users" | "queue" | "chain";

/**
 * Modules metier des membres 2 a 6. Source unique utilisee par :
 * le menu (navigation.ts), les tuiles de la page d'accueil et les pages vides des modules.
 *
 * Coequipiers : quand votre page est prete, remplacez <ModulePlaceholder /> dans
 * src/app/(app)/<votre-dossier>/page.tsx par votre propre contenu. Gardez votre
 * entree ici a jour (titre, permissions d'acces).
 */
export interface AppModule {
  id: string;
  member: number;
  href: string;
  title: string;
  /** Sous-titre court du cahier de repartition. */
  tagline: string;
  icon: ModuleIcon;
  /** La page est visible si la personne a AU MOINS UNE de ces permissions. */
  anyOf: Permission[];
}

export const MODULES: AppModule[] = [
  {
    id: "personnel",
    member: 1,
    href: "/personnel",
    title: "Gestion de l'équipe",
    tagline: "Équipe, planning, pointage et congés",
    icon: "users",
    // Tout le personnel y accède (son propre planning, son pointage, ses congés) ; le patron et le chef voient toute l'équipe.
    anyOf: [Permission.STAFF_SELF],
  },
  {
    id: "stock",
    member: 2,
    href: "/stock",
    title: "Inventaire",
    tagline: "Stock physique et mouvements",
    icon: "box",
    anyOf: [Permission.STOCK_READ],
  },
  {
    id: "production",
    member: 3,
    href: "/production",
    title: "Production et recettes",
    tagline: "Du stock à la préparation des plats",
    icon: "chef",
    anyOf: [Permission.MENU_MANAGE, Permission.MENU_SUSPEND],
  },
  {
    id: "commandes",
    member: 4,
    href: "/commandes",
    title: "Commandes",
    tagline: "De la commande à la livraison",
    icon: "cart",
    anyOf: [Permission.ORDERS_TAKE, Permission.ORDERS_KITCHEN, Permission.DELIVERY_HANDLE],
  },
  {
    id: "attente",
    member: 7,
    href: "/attente",
    title: "File d'attente",
    tagline: "Accueil, tables et appels des clients",
    icon: "queue",
    anyOf: [Permission.QUEUE_MANAGE],
  },
  {
    id: "marketplace",
    member: 5,
    href: "/marketplace",
    title: "Marketplace",
    tagline: "Relations entre restaurants et fournisseurs",
    icon: "store",
    anyOf: [
      Permission.PURCHASE_REQUEST,
      Permission.PURCHASE_APPROVE,
      Permission.PURCHASE_RECEIVE,
      Permission.SUPPLIER_CATALOG_MANAGE,
      Permission.SUPPLIER_ORDERS_MANAGE,
      Permission.SUPPLIER_PAYMENTS_MANAGE,
    ],
  },
  {
    id: "finance",
    member: 6,
    href: "/finance",
    title: "Finance et reporting",
    tagline: "Suivi financier et aide à la décision",
    icon: "chart",
    anyOf: [Permission.ANALYTICS_VIEW, Permission.PAYMENTS_RECORD, Permission.SUPPLIER_PAYMENTS_MANAGE],
  },
  {
    id: "tracabilite",
    member: 6,
    href: "/tracabilite",
    title: "RestoStock Trace",
    tagline: "Traçabilité des lots sur la blockchain",
    icon: "chain",
    anyOf: [Permission.SUPPLIER_ORDERS_MANAGE, Permission.PURCHASE_RECEIVE, Permission.PURCHASE_REQUEST, Permission.STOCK_READ],
  },
];

export function moduleById(id: string): AppModule {
  const m = MODULES.find((x) => x.id === id);
  if (!m) throw new Error(`Module inconnu : ${id}`);
  return m;
}
