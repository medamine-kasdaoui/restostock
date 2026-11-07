import type { MembershipRole } from "./permissions";

export type OrganizationType = "RESTAURANT" | "SUPPLIER";
export type OrganizationStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";
export type MembershipStatus = "ACTIVE" | "SUSPENDED";

/** Donnees de la personne connectee (reponse de GET /api/auth/me). */
export interface CurrentUser {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  /** STAFF = equipe (organisation, permissions) ; CLIENT = espace client. */
  accountType: "STAFF" | "CLIENT";
  isPlatformAdmin: boolean;
  mustChangePassword: boolean;
  role: MembershipRole | "ADMIN_TECH" | null;
  roleLabel: string | null;
  membershipId: string | null;
  organizationId: string | null;
  organizationName: string | null;
  organizationType: OrganizationType | null;
  permissions: string[];
}

export interface MembershipSummary {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationType: OrganizationType;
  role: MembershipRole;
  roleLabel: string;
}

export interface MeResponse {
  user: CurrentUser;
  timezone: string;
  memberships: MembershipSummary[];
  needsOrganizationChoice: boolean;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** Notification du module Notifications (espace client ET application d'equipe). */
export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  /** Lien interne relatif (ex. /client/commandes/:id), null si aucune page. */
  link: string | null;
  organizationId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationList {
  items: NotificationItem[];
  unreadCount: number;
}

export interface Employee {
  membershipId: string;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  role: MembershipRole;
  roleLabel: string;
  delegations: string[];
  status: MembershipStatus;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  canManage: boolean;
  activeSessions?: number;
}

export interface Organization {
  id: string;
  type: OrganizationType;
  name: string;
  status: OrganizationStatus;
  statusReason: string | null;
  activity: string | null;
  contactEmail: string | null;
  phone: string | null;
  address: string | null;
  createdAt: string;
  updatedAt: string;
  ownersCount?: number;
  owners?: Employee[];
  /** Renseigne a l'inscription d'un fournisseur (zones, modes de paiement). */
  supplierProfile?: { deliveryZones: string; paymentMethods: ("CASH" | "ONLINE")[] } | null;
}

export interface AuditEntry {
  id: string;
  actorUserId: string | null;
  actorName: string | null;
  actorRole: string | null;
  organizationId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  details: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

export interface OpeningHoursDay {
  day: number;
  closed: boolean;
  open: string;
  close: string;
}

export interface RestaurantSettingsView {
  organization: { id: string; name: string; contactEmail: string | null; phone: string | null; address: string | null };
  settings: {
    organizationId: string;
    timezone: string;
    currency: string;
    currencyDecimals: number;
    openingHours: OpeningHoursDay[];
    serviceModes: { onSite: boolean; takeaway: boolean; delivery: boolean };
    deliveryFee: string;
    pendingOrderTimeoutMinutes: number;
    updatedAt: string;
  };
}

export interface OrganizationDashboard {
  scope: "ORGANIZATION";
  organization: { id: string; name: string; type: OrganizationType };
  staff: { active: number; suspended: number; byRole: Partial<Record<MembershipRole, number>>; pendingPasswordChange: number };
  security: { activeSessions: number; failedLogins24h: number };
  activity: { actions7d: number; recent: AuditEntry[] };
  settingsWarnings: string[];
}

export interface PlatformDashboard {
  scope: "PLATFORM";
  organizations: Record<OrganizationType, Record<OrganizationStatus, number>>;
  pendingSuppliers: { id: string; name: string; activity: string | null; createdAt: string }[];
  accounts: { activeOwners: number };
  security: { failedLogins24h: number };
  activity: { recent: AuditEntry[] };
}

// ---------------------------------------------------------------- Espace client

/** Profil du client connecte (GET /api/client/profile). */
export interface ClientProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  address: string | null;
  accountType: "STAFF" | "CLIENT";
  createdAt: string;
  lastLoginAt: string | null;
}

/** Ligne d'une commande vue par SON client. */
export interface ClientOrderLine {
  id: string;
  dishName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  options: { label: string; type: "EXTRA" | "REMOVAL"; priceDelta: number }[];
  notes: string | null;
}

export interface ClientOrder {
  id: string;
  dailyNumber: number;
  businessDate: string;
  channel: "TABLE" | "COUNTER" | "PICKUP" | "DELIVERY";
  status: string;
  statusLabel: string;
  paymentStatus: "DUE" | "PARTIAL" | "PAID" | "REFUND_PENDING" | "REFUNDED";
  paymentChoice: "ONLINE" | "CASH_ON_DELIVERY";
  paidAmount: number;
  remainingAmount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  currency: string;
  customerName: string | null;
  customerPhone?: string | null;
  customerNote: string | null;
  tableLabel: string | null;
  delivery: { address: string } | null;
  /** Chronologie des changements de statut (pour le suivi). */
  events: { fromStatus: string | null; toStatus: string; action: string; reason: string | null; createdAt: string }[];
  lines: ClientOrderLine[];
  payments: { id: string; amount: number; method: string; createdAt: string }[];
  createdAt: string;
  updatedAt: string;
}

/** Creneau de reservation (calcul serveur : capacite reelle - reserves). */
export interface ReservationSlot {
  time: string;
  capacity: number;
  booked: number;
  remaining: number;
  available: boolean;
}

export interface AvailabilityResponse {
  date: string;
  open: boolean;
  timezone: string;
  capacity: number;
  slots: ReservationSlot[];
  opening: string | null;
  closing: string | null;
}

export interface ClientReservation {
  id: string;
  reference: string;
  name: string;
  phone: string;
  date: string;
  time: string;
  guests: number;
  note: string | null;
  status: "PENDING" | "CONFIRMED" | "REJECTED" | "CANCELLED" | "COMPLETED";
  statusLabel: string;
  statusReason: string | null;
  tables: string[];
  createdAt: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
}

/** Statut d'un paiement en ligne (GET /api/client/payments/:id). */
export interface ClientPayment {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  status: "INITIATED" | "SUCCEEDED" | "FAILED" | "EXPIRED";
  statusLabel: string;
  provider: "mock" | "konnect";
  providerReference: string;
  failureReason: string | null;
  createdAt: string;
  paidAt: string | null;
}

export interface ClientPaymentView {
  payment: ClientPayment;
  order: {
    id: string;
    dailyNumber: number;
    status: string;
    statusLabel: string;
    paymentStatus: ClientOrder["paymentStatus"];
    total: number;
    currency: string;
    createdAt: string;
  } | null;
}
