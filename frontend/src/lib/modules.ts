import { Permission } from "./permissions";

export type ModuleIcon = "box" | "chef" | "cart" | "store" | "chart";

/**
 * Modules metier des membres 2 a 6. Source unique utilisee par :
 * le menu (navigation.ts), les tuiles de la page d'accueil et les pages "en construction".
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
  features: string[];
  /** Fonction d'IA prevue pour le module. */
  ai: string;
  /** Dossiers ou commencer le developpement. */
  frontendDir: string;
  backendDir: string;
}

export const MODULES: AppModule[] = [
  {
    id: "stock",
    member: 2,
    href: "/stock",
    title: "Inventaire",
    tagline: "Stock physique et mouvements",
    icon: "box",
    anyOf: [Permission.STOCK_READ],
    features: [
      "Ingrédients, unités et catégories (création, modification, archivage)",
      "Entrées, sorties, pertes et inventaires",
      "Lots, dates de péremption et seuils d'alerte",
      "Alertes intelligentes sur les ruptures",
    ],
    ai: "Scan des factures et bons de livraison",
    frontendDir: "frontend/src/app/(app)/stock/",
    backendDir: "backend/src/stock/",
  },
  {
    id: "production",
    member: 3,
    href: "/production",
    title: "Production et recettes",
    tagline: "Du stock à la préparation des plats",
    icon: "chef",
    anyOf: [Permission.MENU_MANAGE, Permission.MENU_SUSPEND],
    features: [
      "Recettes et fiches techniques",
      "Calcul automatique des ingrédients consommés",
      "Coût de revient des plats",
      "Menus et disponibilité des plats",
    ],
    ai: "Proposition de recettes selon les stocks disponibles",
    frontendDir: "frontend/src/app/(app)/production/",
    backendDir: "backend/src/production/",
  },
  {
    id: "commandes",
    member: 4,
    href: "/commandes",
    title: "Commandes",
    tagline: "De la commande à la livraison",
    icon: "cart",
    anyOf: [Permission.ORDERS_TAKE, Permission.ORDERS_KITCHEN, Permission.DELIVERY_HANDLE],
    features: [
      "Catalogue des plats et panier client",
      "Création et suivi des commandes",
      "Sur place, à emporter et en livraison",
      "Écran de suivi pour la cuisine",
      "QR code de retrait",
    ],
    ai: "Estimation du temps de préparation",
    frontendDir: "frontend/src/app/(app)/commandes/",
    backendDir: "backend/src/orders/",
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
    ],
    features: [
      "Profils et catalogues fournisseurs",
      "Publication des produits, prix et quantités",
      "Recherche et comparaison des offres",
      "Commandes d'approvisionnement et suivi des livraisons",
    ],
    ai: "Classement des offres selon le prix et les besoins",
    frontendDir: "frontend/src/app/(app)/marketplace/",
    backendDir: "backend/src/marketplace/",
  },
  {
    id: "finance",
    member: 6,
    href: "/finance",
    title: "Finance et reporting",
    tagline: "Suivi financier et aide à la décision",
    icon: "chart",
    anyOf: [Permission.ANALYTICS_VIEW, Permission.PAYMENTS_RECORD, Permission.SUPPLIER_PAYMENTS_MANAGE],
    features: [
      "Paiements clients et fournisseurs",
      "Dépenses, recettes et suivi de caisse",
      "Indicateurs de ventes, d'achats et de pertes",
      "Graphiques, rapports et exports",
    ],
    ai: "Résumé des performances et détection d'anomalies",
    frontendDir: "frontend/src/app/(app)/finance/",
    backendDir: "backend/src/finance/",
  },
];

export function moduleById(id: string): AppModule {
  const m = MODULES.find((x) => x.id === id);
  if (!m) throw new Error(`Module inconnu : ${id}`);
  return m;
}
