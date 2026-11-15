/** Libelles francais centralises (le cahier demande des textes regroupes pour une future traduction). */

export const ROLE_LABELS: Record<string, string> = {
  ADMIN_TECH: "Administrateur technique",
  PATRON: "Patron",
  CHEF: "Chef",
  CAISSIER: "Caissier",
  LIVREUR: "Livreur",
  PERSONNEL: "Personnel",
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
  REJECTED: "Refusée",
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
  AUTH_WALLET_LINKED: "Connexion MetaMask activée",
  AUTH_WALLET_UNLINKED: "Connexion MetaMask retirée",
  AUTH_ORGANIZATION_SELECTED: "Organisation choisie",
  USER_REMOVED: "Employé retiré du restaurant",
  REGISTRATION_APPROVED: "Inscription acceptée",
  REGISTRATION_REJECTED: "Inscription refusée",
  ONBOARDING_DEMO_PAYMENT_CONFIRMED: "Paiement démo et activation",
  PASSWORD_RESET_COMPLETED: "Mot de passe réinitialisé",
  ORGANIZATION_REJECTED: "Fournisseur refusé",
  USER_CREATED: "Compte créé",
  USER_UPDATED: "Compte modifié",
  USER_ROLE_CHANGED: "Rôle ou délégations modifiés",
  USER_DEACTIVATED: "Compte désactivé",
  USER_REACTIVATED: "Compte réactivé",
  USER_SESSIONS_REVOKED: "Sessions fermées",
  ORGANIZATION_CREATED: "Organisation créée",
  SUPPLIER_REGISTERED: "Inscription d'un fournisseur",
  ORGANIZATION_UPDATED: "Organisation modifiée",
  ORGANIZATION_ACTIVATED: "Organisation activée",
  ORGANIZATION_SUSPENDED: "Organisation suspendue",
  TRACE_WALLET_LINKED: "Compte MetaMask lié (RestoStock Trace)",
  TRACE_LOT_CREATED: "Lot de traçabilité créé",
  TRACE_LOT_STEP_CONFIRMED: "Étape de lot confirmée sur la blockchain",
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
  // Module Commandes (membre 4).
  ORDER_ACCEPT: "Commande acceptée",
  ORDER_REJECT: "Commande refusée",
  ORDER_START: "Préparation commencée",
  ORDER_READY: "Commande prête",
  ORDER_CANCEL: "Commande annulée",
  ORDER_HANDOVER: "Commande remise au client",
  ORDER_DISPATCH: "Commande confiée au livreur",
  ORDER_DELIVER: "Commande livrée",
  ORDER_PAYMENT_RECORDED: "Paiement encaissé",
  ORDER_PAYMENT_CORRECTED: "Paiement corrigé",
  ORDER_INCIDENT_CREATED: "Incident signalé",
  ORDER_INCIDENT_RESOLVED: "Incident résolu",
  // Module Gestion de l'équipe (membre 1).
  STAFF_PROFILE_SAVED: "Fiche du personnel enregistrée",
  STAFF_SHIFT_CREATED: "Service planifié",
  STAFF_SHIFT_UPDATED: "Service modifié",
  STAFF_SHIFT_CANCELLED: "Service annulé",
  STAFF_PLANNING_APPLIED: "Planning proposé appliqué",
  STAFF_TIME_CORRECTED: "Pointage corrigé",
  STAFF_HOURS_EXPORTED: "Heures du mois exportées",
  STAFF_LEAVE_REQUESTED: "Congé demandé",
  STAFF_LEAVE_APPROVED: "Congé validé",
  STAFF_LEAVE_REJECTED: "Congé refusé",
  STAFF_LEAVE_CANCELLED: "Congé annulé",
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Espèces",
  ONLINE: "Paiement en ligne",
  CASH_ON_DELIVERY: "Espèces à la livraison",
};

/** Choix de paiement exprime PAR LE CLIENT a la commande. */
export const PAYMENT_CHOICE_LABELS: Record<string, string> = {
  ONLINE: "Paiement en ligne",
  CASH_ON_DELIVERY: "Espèces à la livraison",
};

/** Statut du reglement d'une commande. */
export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  DUE: "Non payé",
  PARTIAL: "Partiellement payé",
  PAID: "Payé",
  REFUND_PENDING: "Remboursement en cours",
  REFUNDED: "Remboursé",
};

/** Statuts de commande (meme codes que le backend, libelles proches du cahier). */
export const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING: "En attente",
  ACCEPTED: "Confirmée",
  REJECTED: "Refusée",
  EXPIRED: "Expirée",
  IN_PREPARATION: "En préparation",
  READY: "Prête",
  OUT_FOR_DELIVERY: "En livraison",
  COMPLETED: "Livrée",
  CANCELLED_BEFORE_PREPARATION: "Annulée",
  CANCELLED_AFTER_PREPARATION: "Annulée",
};

/** Statuts de reservation de table. */
export const RESERVATION_STATUS_LABELS: Record<string, string> = {
  PENDING: "En attente",
  CONFIRMED: "Confirmée",
  REJECTED: "Refusée",
  CANCELLED: "Annulée",
  COMPLETED: "Terminée",
};

export const CHANNEL_LABELS: Record<string, string> = {
  TABLE: "Sur place",
  COUNTER: "Au comptoir",
  PICKUP: "À emporter",
  DELIVERY: "Livraison",
};

/** Ton du Badge associe a un statut de commande / reservation / paiement. */
export function stateTone(status: string): "success" | "warning" | "danger" | "neutral" | "info" {
  if (["PAID", "COMPLETED", "CONFIRMED", "READY"].includes(status)) return "success";
  if (["PENDING", "IN_PREPARATION", "PARTIAL", "OUT_FOR_DELIVERY"].includes(status)) return "warning";
  if (["REJECTED", "CANCELLED", "CANCELLED_BEFORE_PREPARATION", "CANCELLED_AFTER_PREPARATION", "EXPIRED", "FAILED"].includes(status)) return "danger";
  if (["ACCEPTED"].includes(status)) return "info";
  return "neutral";
}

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
  from: "De",
  to: "Vers",
  amount: "Montant",
  resolution: "Résolution",
  description: "Description",
  otherSessionsClosed: "Autres sessions fermées",
  type: "Type",
  status: "Statut",
  ownerEmail: "E-mail du responsable",
  ownerRole: "Rôle du responsable",
  organization: "Organisation",
  deliveryZones: "Zones desservies",
  paymentMethods: "Modes de paiement",
};
