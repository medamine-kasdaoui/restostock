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
