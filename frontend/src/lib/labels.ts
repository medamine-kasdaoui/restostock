/** Libelles francais centralises (le cahier demande des textes regroupes pour une future traduction). */

export const ROLE_LABELS: Record<string, string> = {
  ADMIN_TECH: "Administrateur technique",
  PATRON: "Patron",
  CHEF: "Chef",
  CAISSIER: "Caissier",
  LIVREUR: "Livreur",
  FOURNISSEUR: "Fournisseur",
};

export const PERMISSION_LABELS: Record<string, string> = {
  "costs.view": "Voir les coûts matière et les marges",
  "stock.manage": "Gérer les ingrédients et les inventaires",
  "purchase.approve": "Valider les achats",
  "purchase.receive": "Réceptionner les livraisons fournisseurs",
};

export const MEMBERSHIP_STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Actif",
  SUSPENDED: "Désactivé",
};

export const ORGANIZATION_STATUS_LABELS: Record<string, string> = {
  PENDING: "En attente",
  ACTIVE: "Active",
  SUSPENDED: "Suspendue",
};

export const ORGANIZATION_TYPE_LABELS: Record<string, string> = {
  RESTAURANT: "Restaurant",
  SUPPLIER: "Fournisseur",
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  AUTH_LOGIN: "Connexion",
  AUTH_LOGOUT: "Déconnexion",
  AUTH_PASSWORD_CHANGED: "Mot de passe modifié",
  AUTH_ORGANIZATION_SELECTED: "Organisation choisie",
  USER_CREATED: "Compte créé",
  USER_UPDATED: "Compte modifié",
  USER_ROLE_CHANGED: "Rôle ou délégations modifiés",
  USER_DEACTIVATED: "Compte désactivé",
  USER_REACTIVATED: "Compte réactivé",
  USER_SESSIONS_REVOKED: "Sessions fermées",
  ORGANIZATION_CREATED: "Organisation créée",
  ORGANIZATION_UPDATED: "Organisation modifiée",
  ORGANIZATION_ACTIVATED: "Organisation activée",
  ORGANIZATION_SUSPENDED: "Organisation suspendue",
  ORGANIZATION_OWNER_ADDED: "Responsable ajouté",
  SETTINGS_UPDATED: "Paramètres modifiés",
  // Module 2 — Inventaire (backend/src/audit/audit-actions.ts).
  STOCK_CATEGORY_CREATED: "Catégorie créée",
  STOCK_CATEGORY_UPDATED: "Catégorie modifiée",
  STOCK_INGREDIENT_CREATED: "Ingrédient créé",
  STOCK_INGREDIENT_UPDATED: "Ingrédient modifié",
  STOCK_LOT_CREATED: "Lot enregistré",
  STOCK_MOVEMENT_RECORDED: "Mouvement de stock",
  STOCK_CORRECTED: "Correction de stock",
  INVENTORY_STARTED: "Inventaire démarré",
  INVENTORY_VALIDATED: "Inventaire validé",
  INVENTORY_CANCELLED: "Inventaire annulé",
  STOCK_ALERT_RESOLVED: "Alerte résolue",
  AI_SCAN_RECORDED: "Document scanné",
  AI_SCAN_CONFIRMED: "Scan confirmé",
  AI_SCAN_REJECTED: "Scan rejeté",
  AI_SCAN_OCR_RETRIED: "OCR relancé",
};

export const DAY_LABELS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

export const FIELD_LABELS: Record<string, string> = {
  firstName: "Prénom",
  lastName: "Nom",
  phone: "Téléphone",
  role: "Rôle",
  delegations: "Délégations",
  name: "Nom",
  activity: "Activité",
  contactEmail: "E-mail de contact",
  address: "Adresse",
  timezone: "Fuseau horaire",
  currency: "Devise",
  currencyDecimals: "Décimales",
  openingHours: "Horaires",
  serviceModes: "Modes de service",
  deliveryFee: "Frais de livraison",
  pendingOrderTimeoutMinutes: "Délai d'expiration des commandes",
  before: "Avant",
  after: "Après",
  reason: "Motif",
  sessionsClosed: "Sessions fermées",
  otherSessionsClosed: "Autres sessions fermées",
  type: "Type",
  status: "Statut",
  ownerEmail: "E-mail du responsable",
  ownerRole: "Rôle du responsable",
  organization: "Organisation",
};
