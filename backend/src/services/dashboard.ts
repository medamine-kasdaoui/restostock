import type { AuthContext, OrganizationAuthContext } from '../lib/auth-context';
import { Errors } from '../lib/errors';
import { MembershipRole, OrganizationType, PLATFORM_ADMIN_ROLE } from '../lib/permissions';
import { AuditLogModel } from '../models/audit-log';
import { LoginAttemptModel } from '../models/login-attempt';
import { SessionModel } from '../models/session';
import { MembershipModel, MembershipStatus } from '../models/membership';
import { UserModel } from '../models/user';
import { OrganizationModel, OrganizationStatus, type Organization } from '../models/organization';
import { RestaurantSettingsModel } from '../models/restaurant-settings';

const DAY_MS = 24 * 3600_000;
const RECENT_ACTIVITY = 8;

/**
 * Indicateurs du tableau de bord administratif, tous calcules par des
 * agregations MongoDB sur les vraies donnees (aucune valeur figee).
 * Les autres modules (ventes, alertes stock...) ajouteront leurs propres cartes.
 * Port fidele de backend/src/dashboard/dashboard.service.ts.
 */
export async function getDashboard(auth: AuthContext) {
  if (auth.isPlatformAdmin) return platform();
  // Equivalent de requireOrganization : sans organisation active, pas de
  // tableau de bord metier (le patron doit d'abord en selectionner une).
  if (!auth.organizationId) throw Errors.forbidden("Choisissez d'abord une organisation.");
  return organization(auth as OrganizationAuthContext);
}

async function organization(auth: OrganizationAuthContext) {
  const org = auth.organizationId;
  const since = new Date(Date.now() - DAY_MS);

  const byRoleStatus = await MembershipModel.aggregate<{
    _id: { role: MembershipRole; status: MembershipStatus };
    n: number;
  }>([{ $match: { organizationId: org, archivedAt: null } }, { $group: { _id: { role: '$role', status: '$status' }, n: { $sum: 1 } } }]);

  const byRole: Partial<Record<MembershipRole, number>> = {};
  let active = 0;
  let suspended = 0;
  for (const row of byRoleStatus) {
    const n = row.n;
    if (row._id.status === MembershipStatus.ACTIVE) {
      active += n;
      byRole[row._id.role] = (byRole[row._id.role] ?? 0) + n;
    } else suspended += n;
  }

  // Comptes actifs de CE restaurant qui doivent encore changer leur mot de passe.
  const activeUserIds = (
    await MembershipModel.find({ organizationId: org, status: MembershipStatus.ACTIVE, archivedAt: null }, { userId: 1 }).lean()
  ).map((m) => m.userId);
  const pendingPasswordChange = activeUserIds.length
    ? await UserModel.countDocuments({ _id: { $in: activeUserIds }, mustChangePassword: true })
    : 0;

  const membershipIds = await MembershipModel.distinct('_id', { organizationId: org, archivedAt: null });
  const activeSessions = await SessionModel.countDocuments({
    membershipId: { $in: membershipIds },
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });

  // Echecs de connexion sur les comptes de CE restaurant uniquement.
  const failedLogins24h = activeUserIds.length
    ? await LoginAttemptModel.countDocuments({ success: false, createdAt: { $gte: since }, userId: { $in: activeUserIds } })
    : 0;

  const actions7d = await AuditLogModel.countDocuments({
    organizationId: org,
    createdAt: { $gte: new Date(Date.now() - 7 * DAY_MS) },
  });

  const settings = await RestaurantSettingsModel.findById(org);
  const orgRow = await OrganizationModel.findById(org);
  const settingsWarnings: string[] = [];
  if (auth.organizationType === OrganizationType.RESTAURANT && settings && orgRow) {
    if (!orgRow.phone) settingsWarnings.push('Téléphone du restaurant non renseigné.');
    if (!orgRow.address) settingsWarnings.push('Adresse du restaurant non renseignée.');
    if (settings.openingHours.every((d) => d.closed)) settingsWarnings.push('Le restaurant est fermé tous les jours.');
    if (settings.serviceModes.delivery && Number(settings.deliveryFee) === 0) {
      settingsWarnings.push('Livraison activée avec des frais de 0 : vérifiez que c’est voulu.');
    }
  }

  return {
    scope: 'ORGANIZATION' as const,
    organization: { id: org, name: auth.organizationName, type: auth.organizationType },
    staff: { active, suspended, byRole, pendingPasswordChange },
    security: { activeSessions, failedLogins24h },
    activity: { actions7d, recent: await recent({ organizationId: org }) },
    settingsWarnings,
  };
}

async function platform() {
  const rows = await OrganizationModel.aggregate<{ _id: { type: OrganizationType; status: OrganizationStatus }; n: number }>([
    { $group: { _id: { type: '$type', status: '$status' }, n: { $sum: 1 } } },
  ]);

  const empty = () => ({ PENDING: 0, ACTIVE: 0, SUSPENDED: 0, REJECTED: 0 }) as Record<OrganizationStatus, number>;
  const organizations = { [OrganizationType.RESTAURANT]: empty(), [OrganizationType.SUPPLIER]: empty() };
  for (const r of rows) organizations[r._id.type][r._id.status] = r.n;

  const pendingSuppliers = await OrganizationModel.find({
    type: OrganizationType.SUPPLIER,
    status: OrganizationStatus.PENDING,
  })
    .sort({ createdAt: 1 })
    .limit(5);

  const failedLogins24h = await LoginAttemptModel.countDocuments({
    success: false,
    createdAt: { $gte: new Date(Date.now() - DAY_MS) },
  });

  const activeOwners = await MembershipModel.countDocuments({
    status: MembershipStatus.ACTIVE,
    archivedAt: null,
    role: { $in: [MembershipRole.PATRON, MembershipRole.FOURNISSEUR] },
  });

  return {
    scope: 'PLATFORM' as const,
    organizations,
    pendingSuppliers: pendingSuppliers.map((o) => ({ id: o._id, name: o.name, activity: o.activity ?? null, createdAt: o.createdAt })),
    accounts: { activeOwners },
    security: { failedLogins24h },
    activity: { recent: await recent({ actorRole: PLATFORM_ADMIN_ROLE }) },
  };
}

async function recent(where: { organizationId?: string; actorRole?: string }) {
  // .lean() : on mappe explicitement `id` (le virtual Mongoose n'existe pas sur les docs plats).
  const rows = await AuditLogModel.find(where).sort({ createdAt: -1, _id: -1 }).limit(RECENT_ACTIVITY).lean();
  return rows.map((r) => ({ ...r, id: r._id }));
}
