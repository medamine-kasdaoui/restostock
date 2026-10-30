import type { NextRequest } from 'next/server';
import type { ClientSession } from 'mongoose';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { Errors } from '../lib/errors';
import type { Page } from '../lib/pagination';
import { plain } from '../lib/mongoose';
import {
  DELEGABLE_PERMISSIONS,
  MembershipRole,
  ROLE_LABELS,
  ROLES_ASSIGNABLE_BY_PATRON,
} from '../lib/permissions';
import { clientIp } from '../lib/request-info';
import { AuditAction } from '../lib/audit-actions';
import type { CreateEmployeeDto } from '../dto/create-employee.dto';
import type { UpdateEmployeeDto } from '../dto/update-employee.dto';
import type { UsersQueryDto } from '../dto/users-query.dto';
import { recordAudit, escapeRegex } from './audit';
import { checkDelegations, createWithMembership } from './accounts';
import {
  countActiveForMembership,
  revokeAllForMembership,
} from './session';
import { withTransaction } from './transaction';
import { MembershipModel, MembershipStatus, type Membership } from '../models/membership';
import { UserModel, type User } from '../models/user';

/** Vue d'un compte telle qu'envoyee au client (jamais d'empreinte de mot de passe). */
export interface EmployeeView {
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
  lastLoginAt: Date | null;
  createdAt: Date;
  /** Calcule par le serveur : l'interface s'en sert pour griser les boutons, le serveur revérifie. */
  canManage: boolean;
}

/** Affectation + compte associe (le MongoDB n'a pas de jointure : les deux sont chargees ensemble). */
export interface EmployeeRow {
  membership: Membership;
  user: User;
}

export function toEmployeeView(row: EmployeeRow, auth: { userId: string }, canManageRole: boolean): EmployeeView {
  const { membership: m, user } = row;
  return {
    membershipId: m._id,
    userId: m.userId,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phone: user.phone ?? null,
    role: m.role as MembershipRole,
    roleLabel: ROLE_LABELS[m.role as MembershipRole],
    delegations: m.delegations,
    status: m.status as MembershipStatus,
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: m.createdAt,
    canManage: canManageRole && m.userId !== auth.userId,
  };
}

const patronCanManage = (role: MembershipRole) => ROLES_ASSIGNABLE_BY_PATRON.includes(role);

/**
 * Gestion des employes d'UN restaurant par son patron (ACC-01).
 * Chaque requete est filtree par auth.organizationId, issu de la session.
 * Port fidele de backend/src/users/users.service.ts.
 */
export async function listUsers(auth: OrganizationAuthContext, query: UsersQueryDto): Promise<Page<EmployeeView>> {
  const filter: Record<string, unknown> = { organizationId: auth.organizationId, archivedAt: null };
  if (query.role) filter.role = query.role;
  if (query.status) filter.status = query.status;

  // Le tri et la recherche portent sur le COMPTE (nom, e-mail), pas sur l'affectation :
  // deux collections, donc on charge la page triee puis les comptes associes.
  const rows = await MembershipModel.find(filter).sort({ createdAt: 1 });
  const all = await attachUsers(rows);
  const searched = query.search ? all.filter((r) => matchesSearch(r, query.search!)) : all;
  // Tri SQL equivalent : u.lastName ASC, u.firstName ASC.
  searched.sort(
    (a, b) =>
      a.user.lastName.localeCompare(b.user.lastName, 'fr') ||
      a.user.firstName.localeCompare(b.user.firstName, 'fr') ||
      a.membership.createdAt.getTime() - b.membership.createdAt.getTime(),
  );
  const total = searched.length;
  const skip = (query.page - 1) * query.pageSize;
  const page = searched.slice(skip, skip + query.pageSize);
  return {
    items: page.map((r) => toEmployeeView(r, auth, patronCanManage(r.membership.role as MembershipRole))),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function getUser(auth: OrganizationAuthContext, membershipId: string) {
  const row = await findInOrganization(undefined, auth, membershipId);
  const activeSessions = await countActiveForMembership(row.membership._id);
  return { ...toEmployeeView(row, auth, patronCanManage(row.membership.role as MembershipRole)), activeSessions };
}

export async function createUser(auth: OrganizationAuthContext, dto: CreateEmployeeDto, req: NextRequest): Promise<EmployeeView> {
  assertAssignable(dto.role);
  return withTransaction(async (session) => {
    const { membership } = await createWithMembership(session, dto, auth.organizationId, dto.role, dto.delegations ?? []);
    const created = await findRow(session, membership.userId, membership);
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.USER_CREATED,
        target: targetOf(created),
        details: { role: membership.role, delegations: membership.delegations },
        ip: clientIp(req),
      },
      session,
    );
    return toEmployeeView(created, auth, true);
  });
}

export async function updateUser(
  auth: OrganizationAuthContext,
  membershipId: string,
  dto: UpdateEmployeeDto,
  req: NextRequest,
): Promise<EmployeeView> {
  return withTransaction(async (session) => {
    const row = await findManageable(session, auth, membershipId);
    const m = row.membership;
    const user = row.user;

    // --- Identite ---
    const identityChanges: Record<string, { before: unknown; after: unknown }> = {};
    const userPatch: Record<string, unknown> = {};
    for (const key of ['firstName', 'lastName', 'phone'] as const) {
      if (dto[key] !== undefined && dto[key] !== user[key]) {
        identityChanges[key] = { before: user[key], after: dto[key] };
        userPatch[key] = dto[key];
      }
    }

    // --- Role et delegations ---
    const newRole = (dto.role ?? m.role) as MembershipRole;
    if (dto.role !== undefined) assertAssignable(dto.role);
    // Si le role change sans liste explicite, on garde les delegations encore valables pour le nouveau role.
    const requested =
      dto.delegations ??
      (newRole === m.role
        ? m.delegations
        : m.delegations.filter((d) => (DELEGABLE_PERMISSIONS[newRole] ?? ([] as string[])).includes(d as never)));
    const newDelegations = checkDelegations(newRole, requested);
    const rightsChanged = newRole !== m.role || newDelegations.join() !== [...m.delegations].sort().join();

    if (Object.keys(userPatch).length > 0) {
      await UserModel.updateOne({ _id: m.userId }, { $set: userPatch }, { session });
      await recordAudit(
        {
          auth,
          organizationId: auth.organizationId,
          action: AuditAction.USER_UPDATED,
          target: targetOf(row),
          details: identityChanges,
          ip: clientIp(req),
        },
        session,
      );
    }
    if (rightsChanged) {
      await MembershipModel.updateOne({ _id: m._id }, { $set: { role: newRole, delegations: newDelegations } }, { session });
      await recordAudit(
        {
          auth,
          organizationId: auth.organizationId,
          action: AuditAction.USER_ROLE_CHANGED,
          target: targetOf(row),
          details: {
            role: { before: m.role, after: newRole },
            delegations: { before: m.delegations, after: newDelegations },
          },
          ip: clientIp(req),
        },
        session,
      );
    }
    const updated = await findInOrganization(session, auth, m._id);
    return toEmployeeView(updated, auth, true);
  });
}

export async function setUserStatus(
  auth: OrganizationAuthContext,
  membershipId: string,
  status: MembershipStatus,
  req: NextRequest,
): Promise<EmployeeView> {
  return withTransaction(async (session) => {
    const row = await findManageable(session, auth, membershipId);
    if (row.membership.status === status) return toEmployeeView(row, auth, true);
    await MembershipModel.updateOne({ _id: row.membership._id }, { $set: { status } }, { session });
    // Suspendre = fermer immediatement les sessions ouvertes dans ce restaurant (ACC-01).
    const closed = status === MembershipStatus.SUSPENDED ? await revokeAllForMembership(row.membership._id, session) : 0;
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: status === MembershipStatus.SUSPENDED ? AuditAction.USER_DEACTIVATED : AuditAction.USER_REACTIVATED,
        target: targetOf(row),
        details: status === MembershipStatus.SUSPENDED ? { sessionsClosed: closed } : undefined,
        ip: clientIp(req),
      },
      session,
    );
    return toEmployeeView({ ...row, membership: { ...plain(row.membership), status } }, auth, true);
  });
}

export async function revokeUserSessions(auth: OrganizationAuthContext, membershipId: string, req: NextRequest) {
  return withTransaction(async (session) => {
    const row = await findManageable(session, auth, membershipId);
    const closed = await revokeAllForMembership(row.membership._id, session);
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.USER_SESSIONS_REVOKED,
        target: targetOf(row),
        details: { sessionsClosed: closed },
        ip: clientIp(req),
      },
      session,
    );
    return { sessionsClosed: closed };
  });
}

/** Retire l'affectation de ce restaurant sans supprimer le compte partage ni son historique. */
export async function archiveUser(auth: OrganizationAuthContext, membershipId: string, req: NextRequest): Promise<void> {
  await withTransaction(async (session) => {
    const row = await findManageable(session, auth, membershipId);
    const result = await MembershipModel.updateOne(
      { _id: row.membership._id, organizationId: auth.organizationId, archivedAt: null },
      { $set: { archivedAt: new Date(), status: MembershipStatus.SUSPENDED } },
      { session },
    );
    if (!result.modifiedCount) throw Errors.notFound('Compte déjà retiré de votre organisation.');
    const closed = await revokeAllForMembership(row.membership._id, session);
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.USER_REMOVED,
        target: targetOf(row),
        details: { membershipId: row.membership._id, sessionsClosed: closed },
        ip: clientIp(req),
      },
      session,
    );
  });
}

/** Protection contre l'attribution non autorisee du role administrateur. */
function assertAssignable(role: MembershipRole) {
  if (role === MembershipRole.PATRON) {
    throw Errors.forbidden("Seul l'administrateur technique peut attribuer le rôle Patron.");
  }
  if (!patronCanManage(role)) throw Errors.forbidden("Ce rôle ne peut pas être attribué dans un restaurant.");
}

/** Un compte de l'organisation que le patron a le droit de modifier. */
async function findManageable(session: ClientSession | undefined, auth: OrganizationAuthContext, membershipId: string) {
  const row = await findInOrganization(session, auth, membershipId);
  if (row.membership.userId === auth.userId) {
    // Empeche de s'auto-promouvoir ou de se bloquer soi-meme.
    throw Errors.forbidden('Vous ne pouvez pas modifier votre propre rôle ou statut.');
  }
  if (!patronCanManage(row.membership.role as MembershipRole)) {
    throw Errors.forbidden("Le compte d'un patron ne peut être modifié que par l'administrateur technique.");
  }
  return row;
}

async function findInOrganization(
  session: ClientSession | undefined,
  auth: OrganizationAuthContext,
  membershipId: string,
): Promise<EmployeeRow> {
  const membership = await MembershipModel.findOne({ _id: membershipId, organizationId: auth.organizationId, archivedAt: null }).session(
    session ?? null,
  );
  // Filtre par organisation : un id d'un autre restaurant donne "introuvable", pas "interdit",
  // pour ne pas confirmer son existence.
  if (!membership) throw Errors.notFound('Compte introuvable dans votre organisation.');
  return findRow(session, membership.userId, membership);
}

async function findRow(session: ClientSession | undefined, userId: string, membership: Membership): Promise<EmployeeRow> {
  const user = await UserModel.findById(userId).session(session ?? null);
  if (!user) throw Errors.notFound('Compte introuvable dans votre organisation.');
  return { membership, user: user.toObject() };
}

/** Charge les comptes associes a une liste d'affectations (une seule requete). */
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

function matchesSearch(row: EmployeeRow, search: string): boolean {
  const rx = new RegExp(escapeRegex(search), 'i');
  return rx.test(`${row.user.firstName} ${row.user.lastName}`) || rx.test(row.user.email);
}

function targetOf(row: EmployeeRow) {
  return {
    type: 'USER',
    id: row.membership.userId,
    label: `${row.user.firstName} ${row.user.lastName} (${row.user.email})`,
  };
}
