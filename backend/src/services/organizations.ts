import type { NextRequest } from 'next/server';
import type { ClientSession } from 'mongoose';
import type { AuthContext } from '../lib/auth-context';
import { Errors } from '../lib/errors';
import type { Page } from '../lib/pagination';
import { OrganizationType, OWNER_ROLE_BY_ORGANIZATION } from '../lib/permissions';
import { clientIp } from '../lib/request-info';
import { AuditAction } from '../lib/audit-actions';
import { defaultRestaurantSettings } from '../lib/settings.defaults';
import type { CreateOrganizationDto } from '../dto/create-organization.dto';
import type { RegisterSupplierDto } from '../dto/register-supplier.dto';
import type { OrganizationProfileDto } from '../dto/organization-profile.dto';
import type { OrganizationsQueryDto } from '../dto/organizations-query.dto';
import { escapeRegex, recordAudit } from './audit';
import { createWithMembership } from './accounts';
import { revokeAllForMembership, revokeAllForMemberships } from './session';
import { toEmployeeView, type EmployeeRow } from './users';
import { withTransaction } from './transaction';
import { MembershipModel, MembershipStatus, type Membership } from '../models/membership';
import { OrganizationModel, OrganizationStatus, slugify, type Organization } from '../models/organization';
import { RestaurantSettingsModel } from '../models/restaurant-settings';
import { SessionModel } from '../models/session';
import { UserModel } from '../models/user';
import type { AccountIdentityDto } from '../dto/account-identity.dto';

const PROFILE_FIELDS = ['name', 'activity', 'contactEmail', 'phone', 'address'] as const;

/**
 * Espace de l'administrateur technique : il gere les ORGANISATIONS et leurs
 * comptes principaux, pas leurs donnees internes (stocks, ventes, employes).
 * Port fidele de backend/src/organizations/organizations.service.ts.
 */

export async function listOrganizations(query: OrganizationsQueryDto): Promise<Page<Organization & { ownersCount: number }>> {
  const filter: Record<string, unknown> = {};
  if (query.type) filter.type = query.type;
  if (query.status) filter.status = query.status;
  if (query.search) filter.name = new RegExp(escapeRegex(query.search), 'i');

  const skip = (query.page - 1) * query.pageSize;
  const [items, total] = await Promise.all([
    OrganizationModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.pageSize).lean(),
    OrganizationModel.countDocuments(filter),
  ]);

  // Nombre de comptes principaux actifs par organisation (page seulement).
  let byOrg = new Map<string, number>();
  if (items.length) {
    const counts = await MembershipModel.aggregate<{ _id: string; n: number }>([
      {
        $match: {
          organizationId: { $in: items.map((o) => o._id) },
          role: { $in: Object.values(OWNER_ROLE_BY_ORGANIZATION) },
        },
      },
      { $group: { _id: '$organizationId', n: { $sum: 1 } } },
    ]);
    byOrg = new Map(counts.map((c) => [c._id, c.n]));
  }
  return {
    items: items.map((o) => ({ ...o, id: o._id, _id: o._id, ownersCount: byOrg.get(o._id) ?? 0 })),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function getOrganization(auth: AuthContext, id: string) {
  const org = await findOrThrow(undefined, id);
  const owners = await MembershipModel.find({
    // Uniquement les comptes principaux : l'admin ne voit pas la liste des employes.
    organizationId: id,
    role: OWNER_ROLE_BY_ORGANIZATION[org.type],
  }).sort({ createdAt: 1 });
  const rows = await attachUsers(owners);
  return { ...org, owners: rows.map((r) => toEmployeeView(r, auth, true)) };
}

export async function createOrganization(auth: AuthContext, dto: CreateOrganizationDto, req: NextRequest) {
  return withTransaction(async (session) => {
    const [org] = await OrganizationModel.create(
      [
        {
          type: dto.type,
          name: dto.name,
          activity: dto.activity ?? null,
          contactEmail: dto.contactEmail ?? null,
          phone: dto.phone ?? null,
          address: dto.address ?? null,
          // Adresse publique du menu (/m/:slug) : generee pour un restaurant (module Commandes).
          slug: dto.type === OrganizationType.RESTAURANT ? await uniqueSlug(dto.name) : null,
          // B2B-01 : un fournisseur n'est actif qu'apres revue de son profil.
          status: dto.type === OrganizationType.SUPPLIER ? OrganizationStatus.PENDING : OrganizationStatus.ACTIVE,
          statusReason: null,
        },
      ],
      { session },
    );
    if (org.type === OrganizationType.RESTAURANT) {
      await RestaurantSettingsModel.create([defaultRestaurantSettings(org._id)], { session });
    }
    const { membership } = await createWithMembership(session, dto.owner, org._id, OWNER_ROLE_BY_ORGANIZATION[org.type]);
    await recordAudit(
      {
        auth,
        organizationId: org._id,
        action: AuditAction.ORGANIZATION_CREATED,
        target: { type: 'ORGANIZATION', id: org._id, label: org.name },
        details: { type: org.type, status: org.status, ownerEmail: dto.owner.email, ownerRole: membership.role },
        ip: clientIp(req),
      },
      session,
    );
    return org.toObject();
  });
}

/** Slug public unique : "Le Jasmin" -> "le-jasmin", puis "le-jasmin-2", etc. */
async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name) || 'restaurant';
  let slug = base;
  for (let i = 2; await OrganizationModel.exists({ slug }); i++) slug = `${base}-${i}`;
  return slug;
}

/**
 * Inscription publique d'un fournisseur (B2B-01). Seule route publique qui cree un
 * compte : le fournisseur est cree PENDING et ne peut pas s'activer lui-meme.
 * Le navigateur envoie `owner.password` ; le compte attend `temporaryPassword`.
 */
export async function registerSupplier(dto: RegisterSupplierDto, req: NextRequest) {
  return withTransaction(async (session) => {
    const [org] = await OrganizationModel.create(
      [
        {
          type: OrganizationType.SUPPLIER,
          name: dto.name,
          activity: dto.activity,
          contactEmail: dto.contactEmail ?? null,
          phone: dto.phone,
          address: dto.address,
          supplierProfile: { deliveryZones: dto.deliveryZones, paymentMethods: [...new Set(dto.paymentMethods)] },
          // B2B-01 : un fournisseur n'est actif qu'apres revue de son profil.
          status: OrganizationStatus.PENDING,
          statusReason: null,
          slug: null,
        },
      ],
      { session },
    );
    const { membership } = await createWithMembership(
      session,
      { ...dto.owner, temporaryPassword: dto.owner.password },
      org._id,
      OWNER_ROLE_BY_ORGANIZATION[OrganizationType.SUPPLIER],
    );
    // Action sans personne connectee (auth: null) : inscription publique.
    await recordAudit(
      {
        auth: null,
        organizationId: org._id,
        action: AuditAction.SUPPLIER_REGISTERED,
        target: { type: 'ORGANIZATION', id: org._id, label: org.name },
        details: { activity: dto.activity, ownerEmail: dto.owner.email, ownerRole: membership.role },
        ip: clientIp(req),
      },
      session,
    );
    return {
      status: org.status,
      message: "Inscription enregistrée. Vous pourrez vous connecter dès que l'administrateur aura validé votre compte.",
    };
  });
}

export async function updateOrganization(auth: AuthContext, id: string, dto: OrganizationProfileDto, req: NextRequest) {
  return withTransaction(async (session) => {
    const org = await findOrThrow(session, id);
    const changes: Record<string, { before: unknown; after: unknown }> = {};
    const patch: Record<string, unknown> = {};
    for (const key of PROFILE_FIELDS) {
      const next = (dto as unknown as Record<string, unknown>)[key];
      if (next !== undefined && next !== (org as unknown as Record<string, unknown>)[key]) {
        changes[key] = { before: (org as unknown as Record<string, unknown>)[key], after: next };
        patch[key] = next;
      }
    }
    if (Object.keys(changes).length === 0) return org;
    await OrganizationModel.updateOne({ _id: org._id }, { $set: patch }, { session });
    await recordAudit(
      {
        auth,
        organizationId: org._id,
        action: AuditAction.ORGANIZATION_UPDATED,
        target: { type: 'ORGANIZATION', id: org._id, label: org.name },
        details: changes,
        ip: clientIp(req),
      },
      session,
    );
    return { ...org, ...patch };
  });
}

export async function setOrganizationStatus(
  auth: AuthContext,
  id: string,
  status: OrganizationStatus,
  reason: string | null,
  req: NextRequest,
) {
  return withTransaction(async (session) => {
    const org = await findOrThrow(session, id);
    if (org.status === status) return org;
    const before = org.status;
    await OrganizationModel.updateOne({ _id: org._id }, { $set: { status, statusReason: reason } }, { session });

    let sessionsClosed = 0;
    if (status === OrganizationStatus.SUSPENDED) {
      // Le garde refuse deja l'acces ; on ferme aussi les sessions pour que la liste reste propre.
      const ids = (await MembershipModel.find({ organizationId: id }, { _id: 1 }).session(session)).map((m) => m._id);
      if (ids.length) {
        sessionsClosed = await revokeAllForMemberships(ids, session);
      }
    }
    await recordAudit(
      {
        auth,
        organizationId: org._id,
        action: status === OrganizationStatus.ACTIVE ? AuditAction.ORGANIZATION_ACTIVATED : AuditAction.ORGANIZATION_SUSPENDED,
        target: { type: 'ORGANIZATION', id: org._id, label: org.name },
        details: { before, after: status, reason, sessionsClosed },
        ip: clientIp(req),
      },
      session,
    );
    return { ...org, status, statusReason: reason };
  });
}

/** Ajouter un patron (ou un compte fournisseur) : seul chemin pour attribuer ce role. */
export async function addOwner(auth: AuthContext, id: string, dto: AccountIdentityDto, req: NextRequest) {
  return withTransaction(async (session) => {
    const org = await findOrThrow(session, id);
    const role = OWNER_ROLE_BY_ORGANIZATION[org.type];
    const { membership, user } = await createWithMembership(session, dto, org._id, role);
    await recordAudit(
      {
        auth,
        organizationId: org._id,
        action: AuditAction.OWNER_ADDED,
        target: { type: 'USER', id: user._id, label: `${user.firstName} ${user.lastName} (${user.email})` },
        details: { role, organization: org.name },
        ip: clientIp(req),
      },
      session,
    );
    return toEmployeeView({ membership, user }, auth, true);
  });
}

export async function setOwnerStatus(
  auth: AuthContext,
  orgId: string,
  membershipId: string,
  status: MembershipStatus,
  req: NextRequest,
) {
  return withTransaction(async (session) => {
    const org = await findOrThrow(session, orgId);
    const role = OWNER_ROLE_BY_ORGANIZATION[org.type];
    const m = await MembershipModel.findOne({ _id: membershipId, organizationId: orgId, role }).session(session);
    if (!m) throw Errors.notFound('Compte principal introuvable dans cette organisation.');
    const user = await UserModel.findById(m.userId).session(session);
    if (!user) throw Errors.notFound('Compte principal introuvable dans cette organisation.');
    const row: EmployeeRow = { membership: m.toObject(), user: user.toObject() };
    if (m.status === status) return toEmployeeView(row, auth, true);

    if (status === MembershipStatus.SUSPENDED) {
      const activeOwners = await MembershipModel.countDocuments({
        organizationId: orgId,
        role,
        status: MembershipStatus.ACTIVE,
      });
      // Une organisation sans aucun responsable actif ne pourrait plus etre administree.
      if (activeOwners <= 1) {
        throw Errors.conflict(
          'LAST_OWNER',
          "Impossible de désactiver le dernier responsable actif. Ajoutez d'abord un autre responsable ou suspendez l'organisation.",
        );
      }
    }
    await MembershipModel.updateOne({ _id: m._id }, { $set: { status } }, { session });
    const closed = status === MembershipStatus.SUSPENDED ? await revokeAllForMembership(m._id, session) : 0;
    await recordAudit(
      {
        auth,
        organizationId: orgId,
        action: status === MembershipStatus.SUSPENDED ? AuditAction.USER_DEACTIVATED : AuditAction.USER_REACTIVATED,
        target: { type: 'USER', id: m.userId, label: `${user.firstName} ${user.lastName} (${user.email})` },
        details: { role, sessionsClosed: closed },
        ip: clientIp(req),
      },
      session,
    );
    return toEmployeeView({ membership: { ...m.toObject(), status }, user: user.toObject() }, auth, true);
  });
}

async function findOrThrow(session: ClientSession | undefined, id: string): Promise<Organization> {
  const org = await OrganizationModel.findById(id).session(session ?? null);
  if (!org) throw Errors.notFound('Organisation introuvable.');
  return org.toObject();
}

async function attachUsers(rows: Membership[]): Promise<EmployeeRow[]> {
  if (rows.length === 0) return [];
  const users = await UserModel.find({ _id: { $in: rows.map((m) => m.userId) } });
  const byId = new Map(users.map((u) => [u._id.toString(), u.toObject()] as const));
  const out: EmployeeRow[] = [];
  for (const membership of rows) {
    const user = byId.get(membership.userId);
    if (user) out.push({ membership, user });
  }
  return out;
}
