/**
 * Catalogue central des roles et des permissions de RestoStock AI.
 *
 * Pourquoi un fichier unique ? Tous les modules de l'equipe protegent leurs
 * routes avec ces memes noms. Si chacun inventait ses chaines, une faute de
 * frappe ouvrirait ou fermerait un acces sans que personne ne le voie.
 *
 * Le frontend possede une copie de ce fichier (frontend/src/lib/permissions.ts)
 * qui sert UNIQUEMENT a masquer des boutons. La decision reelle est prise ici.
 */

/** Roles qu'une personne peut avoir DANS une organisation (restaurant ou fournisseur). */
export enum MembershipRole {
  PATRON = 'PATRON',
  CHEF = 'CHEF',
  CAISSIER = 'CAISSIER',
  LIVREUR = 'LIVREUR',
  /** Personnel sans autre fonction dans l'application (serveur, plongeur...) : planning, pointage et conges. */
  PERSONNEL = 'PERSONNEL',
  FOURNISSEUR = 'FOURNISSEUR',
}

/** Role de plateforme : n'appartient a aucune organisation. */
export const PLATFORM_ADMIN_ROLE = 'ADMIN_TECH' as const;

export type ActiveRole = MembershipRole | typeof PLATFORM_ADMIN_ROLE;

export enum OrganizationType {
  RESTAURANT = 'RESTAURANT',
  SUPPLIER = 'SUPPLIER',
}

export const Permission = {
  // --- Module 1 : authentification et administration ---
  DASHBOARD_VIEW: 'admin.dashboard.view',
  USERS_READ: 'users.read',
  USERS_MANAGE: 'users.manage',
  AUDIT_READ: 'audit.read',
  SETTINGS_READ: 'settings.read',
  SETTINGS_UPDATE: 'settings.update',
  ORGANIZATIONS_MANAGE: 'organizations.manage',

  // --- Permissions preparees pour les modules des coequipiers ---
  // Elles ne protegent encore aucune route : chaque membre les utilise
  // dans son module avec @RequirePermission(...).
  STOCK_READ: 'stock.read',
  STOCK_MANAGE: 'stock.manage',
  STOCK_ADJUST: 'stock.adjust',
  MENU_READ: 'menu.read',
  MENU_MANAGE: 'menu.manage',
  MENU_SUSPEND: 'menu.suspend',
  COSTS_VIEW: 'costs.view',
  ORDERS_TAKE: 'orders.take',
  ORDERS_KITCHEN: 'orders.kitchen',
  ORDERS_CANCEL: 'orders.cancel',
  ORDERS_CLOSE_STALE: 'orders.close-stale',
  ORDERS_INCIDENTS_REPORT: 'orders.incidents.report',
  ORDERS_INCIDENTS_RESOLVE: 'orders.incidents.resolve',
  PAYMENTS_RECORD: 'payments.record',
  PAYMENTS_CORRECT: 'payments.correct',
  PICKUP_CONFIRM: 'pickup.confirm',
  DELIVERY_ASSIGN: 'delivery.assign',
  DELIVERY_HANDLE: 'delivery.handle',
  // --- File d'attente virtuelle (file distincte des commandes cuisine) ---
  QUEUE_MANAGE: 'queue.manage',
  QUEUE_CONFIGURE: 'queue.configure',
  PURCHASE_REQUEST: 'purchase.request',
  PURCHASE_APPROVE: 'purchase.approve',
  PURCHASE_RECEIVE: 'purchase.receive',
  ANALYTICS_VIEW: 'analytics.view',
  SUPPLIER_CATALOG_MANAGE: 'supplier.catalog.manage',
  SUPPLIER_ORDERS_MANAGE: 'supplier.orders.manage',
  SUPPLIER_PAYMENTS_MANAGE: 'supplier.payments.manage',
  TAX_READ: 'tax.read',
  TAX_MANAGE: 'tax.manage',

  // --- Module 1 (gestion du personnel) ---
  /** Tout employe d'un restaurant : son propre planning, son pointage, ses demandes de conge. */
  STAFF_SELF: 'staff.self',
  /** Voir l'equipe, le planning general, les pointages et les conges de tous. */
  STAFF_READ: 'staff.read',
  /** Creer les services, corriger les pointages, valider les conges, utiliser l'assistant. */
  STAFF_MANAGE: 'staff.manage',
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];

const P = Permission;

/** Permissions accordees d'office par chaque role (cahier des charges, chapitre 3). */
export const ROLE_PERMISSIONS: Record<ActiveRole, readonly Permission[]> = {
  [PLATFORM_ADMIN_ROLE]: [P.DASHBOARD_VIEW, P.ORGANIZATIONS_MANAGE, P.AUDIT_READ],
  [MembershipRole.PATRON]: [
    P.DASHBOARD_VIEW,
    P.USERS_READ,
    P.USERS_MANAGE,
    P.AUDIT_READ,
    P.SETTINGS_READ,
    P.SETTINGS_UPDATE,
    P.STOCK_READ,
    P.STOCK_MANAGE,
    P.STOCK_ADJUST,
    P.MENU_READ,
    P.MENU_MANAGE,
    P.MENU_SUSPEND,
    P.COSTS_VIEW,
    P.ORDERS_TAKE,
    P.ORDERS_KITCHEN,
    P.ORDERS_CANCEL,
    P.ORDERS_CLOSE_STALE,
    P.ORDERS_INCIDENTS_REPORT,
    P.ORDERS_INCIDENTS_RESOLVE,
    P.PAYMENTS_RECORD,
    P.PAYMENTS_CORRECT,
    P.PICKUP_CONFIRM,
    P.DELIVERY_ASSIGN,
    P.DELIVERY_HANDLE,
    P.QUEUE_MANAGE,
    P.QUEUE_CONFIGURE,
    // ACC-05 : le patron peut cumuler demande, validation et reception.
    P.PURCHASE_REQUEST,
    P.PURCHASE_APPROVE,
    P.PURCHASE_RECEIVE,
    P.ANALYTICS_VIEW,
    P.TAX_READ,
    P.TAX_MANAGE,
    P.STAFF_SELF,
    P.STAFF_READ,
    P.STAFF_MANAGE,
  ],
  [MembershipRole.CHEF]: [
    P.SETTINGS_READ,
    P.STOCK_READ,
    P.STOCK_ADJUST,
    P.MENU_READ,
    P.MENU_MANAGE,
    P.MENU_SUSPEND,
    P.ORDERS_KITCHEN,
    P.ORDERS_INCIDENTS_REPORT,
    P.PURCHASE_REQUEST,
    P.STAFF_SELF,
    P.STAFF_READ,
  ],
  [MembershipRole.CAISSIER]: [
    P.SETTINGS_READ,
    P.MENU_READ,
    P.ORDERS_TAKE,
    P.ORDERS_CANCEL,
    P.ORDERS_CLOSE_STALE,
    P.ORDERS_INCIDENTS_REPORT,
    P.PAYMENTS_RECORD,
    P.PICKUP_CONFIRM,
    P.QUEUE_MANAGE,
    P.STAFF_SELF,
  ],
  [MembershipRole.LIVREUR]: [P.DELIVERY_HANDLE, P.ORDERS_INCIDENTS_REPORT, P.STAFF_SELF],
  [MembershipRole.PERSONNEL]: [P.STAFF_SELF],
  [MembershipRole.FOURNISSEUR]: [
    P.SUPPLIER_CATALOG_MANAGE,
    P.SUPPLIER_ORDERS_MANAGE,
    P.SUPPLIER_PAYMENTS_MANAGE,
    P.TAX_READ,
  ],
};

/**
 * Delegations : droits supplementaires que le patron peut accorder au cas par
 * cas ("couts et achats selon delegation" pour le chef, ACC-05). Une liste
 * blanche par role empeche de deleguer, par exemple, la gestion des comptes.
 */
export const DELEGABLE_PERMISSIONS: Partial<Record<MembershipRole, readonly Permission[]>> = {
  [MembershipRole.CHEF]: [P.COSTS_VIEW, P.STOCK_MANAGE, P.MENU_MANAGE, P.PURCHASE_APPROVE, P.PURCHASE_RECEIVE],
  [MembershipRole.CAISSIER]: [P.PURCHASE_RECEIVE],
};

/** Roles qu'un patron peut attribuer. PATRON et FOURNISSEUR sont reserves a l'admin technique. */
export const ROLES_ASSIGNABLE_BY_PATRON: readonly MembershipRole[] = [
  MembershipRole.CHEF,
  MembershipRole.CAISSIER,
  MembershipRole.LIVREUR,
  MembershipRole.PERSONNEL,
];

/** Role "proprietaire" cree avec chaque type d'organisation. */
export const OWNER_ROLE_BY_ORGANIZATION: Record<OrganizationType, MembershipRole> = {
  [OrganizationType.RESTAURANT]: MembershipRole.PATRON,
  [OrganizationType.SUPPLIER]: MembershipRole.FOURNISSEUR,
};

/** Roles valides selon le type d'organisation (un chef n'existe pas chez un fournisseur). */
export const ROLES_BY_ORGANIZATION: Record<OrganizationType, readonly MembershipRole[]> = {
  [OrganizationType.RESTAURANT]: [
    MembershipRole.PATRON,
    MembershipRole.CHEF,
    MembershipRole.CAISSIER,
    MembershipRole.LIVREUR,
    MembershipRole.PERSONNEL,
  ],
  [OrganizationType.SUPPLIER]: [MembershipRole.FOURNISSEUR],
};

/** Calcule les permissions effectives : celles du role + les delegations autorisees. */
export function resolvePermissions(role: ActiveRole, delegations: readonly string[] = []): Permission[] {
  const base = new Set<Permission>(ROLE_PERMISSIONS[role]);
  if (role !== PLATFORM_ADMIN_ROLE) {
    const allowed = DELEGABLE_PERMISSIONS[role] ?? [];
    // Une delegation hors liste blanche (base modifiee a la main par exemple) est ignoree.
    for (const d of delegations) {
      if ((allowed as readonly string[]).includes(d)) base.add(d as Permission);
    }
  }
  return [...base].sort();
}

export const ROLE_LABELS: Record<ActiveRole, string> = {
  [PLATFORM_ADMIN_ROLE]: 'Administrateur technique',
  [MembershipRole.PATRON]: 'Patron',
  [MembershipRole.CHEF]: 'Chef',
  [MembershipRole.CAISSIER]: 'Caissier',
  [MembershipRole.LIVREUR]: 'Livreur',
  [MembershipRole.PERSONNEL]: 'Personnel',
  [MembershipRole.FOURNISSEUR]: 'Fournisseur',
};
