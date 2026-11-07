/**
 * Copie COTE INTERFACE du catalogue backend (backend/src/common/permissions.ts).
 * Elle sert uniquement a afficher ou masquer des elements : la vraie
 * verification est toujours faite par le backend (API Next.js).
 */
export const Permission = {
  DASHBOARD_VIEW: "admin.dashboard.view",
  USERS_READ: "users.read",
  USERS_MANAGE: "users.manage",
  AUDIT_READ: "audit.read",
  SETTINGS_READ: "settings.read",
  SETTINGS_UPDATE: "settings.update",
  ORGANIZATIONS_MANAGE: "organizations.manage",
  STOCK_READ: "stock.read",
  STOCK_MANAGE: "stock.manage",
  STOCK_ADJUST: "stock.adjust",
  MENU_READ: "menu.read",
  MENU_MANAGE: "menu.manage",
  MENU_SUSPEND: "menu.suspend",
  COSTS_VIEW: "costs.view",
  ORDERS_TAKE: "orders.take",
  ORDERS_KITCHEN: "orders.kitchen",
  ORDERS_CANCEL: "orders.cancel",
  ORDERS_CLOSE_STALE: "orders.close-stale",
  ORDERS_INCIDENTS_REPORT: "orders.incidents.report",
  ORDERS_INCIDENTS_RESOLVE: "orders.incidents.resolve",
  PAYMENTS_CORRECT: "payments.correct",
  DELIVERY_ASSIGN: "delivery.assign",
  PAYMENTS_RECORD: "payments.record",
  PICKUP_CONFIRM: "pickup.confirm",
  DELIVERY_HANDLE: "delivery.handle",
  QUEUE_MANAGE: "queue.manage",
  QUEUE_CONFIGURE: "queue.configure",
  PURCHASE_REQUEST: "purchase.request",
  PURCHASE_APPROVE: "purchase.approve",
  PURCHASE_RECEIVE: "purchase.receive",
  ANALYTICS_VIEW: "analytics.view",
  SUPPLIER_CATALOG_MANAGE: "supplier.catalog.manage",
  SUPPLIER_ORDERS_MANAGE: "supplier.orders.manage",
  SUPPLIER_PAYMENTS_MANAGE: "supplier.payments.manage",
  TAX_READ: "tax.read",
  TAX_MANAGE: "tax.manage",
  STAFF_SELF: "staff.self",
  STAFF_READ: "staff.read",
  STAFF_MANAGE: "staff.manage",
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];

export type MembershipRole = "PATRON" | "CHEF" | "CAISSIER" | "LIVREUR" | "PERSONNEL" | "FOURNISSEUR";

/** Roles qu'un patron peut attribuer (le serveur applique la meme regle). */
export const ROLES_ASSIGNABLE_BY_PATRON: MembershipRole[] = ["CHEF", "CAISSIER", "LIVREUR", "PERSONNEL"];

/** Delegations proposees selon le role (liste blanche identique au backend). */
export const DELEGABLE_PERMISSIONS: Partial<Record<MembershipRole, Permission[]>> = {
  CHEF: [Permission.COSTS_VIEW, Permission.STOCK_MANAGE, Permission.MENU_MANAGE, Permission.PURCHASE_APPROVE, Permission.PURCHASE_RECEIVE],
  CAISSIER: [Permission.PURCHASE_RECEIVE],
};

export function can(user: { permissions: string[] } | null | undefined, permission: Permission): boolean {
  return !!user && user.permissions.includes(permission);
}

/** Vrai si la personne possede AU MOINS UNE des permissions (ex. page commune cuisine + caisse). */
export function canAny(user: { permissions: string[] } | null | undefined, permissions: readonly Permission[]): boolean {
  return permissions.some((p) => can(user, p));
}
