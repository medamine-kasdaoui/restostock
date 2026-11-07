import { createHash, randomBytes } from 'node:crypto';
import type { ClientSession } from 'mongoose';
import type { AuthContext } from '../lib/auth-context';
import { clientIp, userAgent } from '../lib/request-info';
import { loadEnv } from '../lib/env';
import { MembershipModel, MembershipStatus } from '../models/membership';
import { OrganizationModel } from '../models/organization';
import { RegistrationModel } from '../models/registration';
import { SessionModel } from '../models/session';
import { UserModel } from '../models/user';
import { PLATFORM_ADMIN_ROLE, resolvePermissions } from '../lib/permissions';
import type { NextRequest } from 'next/server';

/** Resultat de la lecture d'un cookie de session. */
export type ResolvedSession = AuthContext | 'suspended' | null;

const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Lit le jeton de session dans les cookies de la requete (sans le valider). */
export function readToken(req: NextRequest): string | null {
  const value = req.cookies.get(loadEnv().session.cookieName)?.value;
  return typeof value === 'string' && value.length > 0 && value.length < 200 ? value : null;
}

/** Cree une session et renvoie le jeton EN CLAIR (il ne sera plus jamais lisible ensuite). */
export async function createSession(
  userId: string,
  membershipId: string | null,
  req: NextRequest,
  authVersion = 0,
): Promise<{ token: string }> {
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  const env = loadEnv();
  await SessionModel.create([
    {
      tokenHash: hashToken(token),
      userId,
      membershipId,
      authVersion,
      expiresAt: new Date(now.getTime() + env.session.ttlHours * 3600_000),
      lastSeenAt: now,
      revokedAt: null,
      userAgent: userAgent(req),
      ip: clientIp(req),
    },
  ]);
  return { token };
}

/**
 * Reconstruit le contexte a partir de la base, a chaque requete. Ainsi une
 * suspension (compte, affectation ou organisation) s'applique immediatement.
 * Pas de JOIN en MongoDB : session -> utilisateur -> affectation -> organisation
 * sont quatre lectures, toutes indexees par `_id`.
 */
export async function resolveSession(token: string): Promise<ResolvedSession> {
  const row = await SessionModel.findOne({ tokenHash: hashToken(token), revokedAt: null });
  if (!row || row.expiresAt.getTime() <= Date.now()) return null;
  const session = row.toObject();

  const user = await UserModel.findById(session.userId);
  if (!user) return null;
  if (!user.isActive) return 'suspended';
  // Mot de passe reinitialise depuis l'ouverture de cette session : elle ne vaut plus rien.
  if ((session.authVersion ?? 0) !== (user.authVersion ?? 0)) return null;
  // Compte issu d'une inscription publique : actif seulement une fois l'inscription terminee.
  if (user.registrationId && !(await RegistrationModel.exists({ _id: user.registrationId, status: 'ACTIVE' }))) return 'suspended';

  if (Date.now() - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    // Mise a jour espacee : inutile d'ecrire en base a chaque requete.
    await SessionModel.updateOne({ _id: session._id }, { $set: { lastSeenAt: new Date() } });
  }

  const base = {
    sessionId: session._id,
    userId: user._id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    isPlatformAdmin: user.isPlatformAdmin,
    mustChangePassword: user.mustChangePassword,
    // Compte de la table users : STAFF (equipe) ou CLIENT (espace client).
    accountType: (user.accountType as 'STAFF' | 'CLIENT') ?? 'STAFF',
  };

  if (user.isPlatformAdmin) {
    return {
      ...base,
      role: PLATFORM_ADMIN_ROLE,
      membershipId: null,
      organizationId: null,
      organizationName: null,
      organizationType: null,
      permissions: resolvePermissions(PLATFORM_ADMIN_ROLE),
    };
  }

  if (!session.membershipId) {
    // Connecte, mais l'organisation n'est pas encore choisie : aucune permission.
    return {
      ...base,
      role: null,
      membershipId: null,
      organizationId: null,
      organizationName: null,
      organizationType: null,
      permissions: [],
    };
  }

  const membership = await MembershipModel.findById(session.membershipId);
  if (!membership) {
    return {
      ...base,
      role: null,
      membershipId: null,
      organizationId: null,
      organizationName: null,
      organizationType: null,
      permissions: [],
    };
  }
  const organization = await OrganizationModel.findById(membership.organizationId);
  if (!organization) return 'suspended';

  if (membership.status !== MembershipStatus.ACTIVE || organization.status !== 'ACTIVE') {
    return 'suspended';
  }

  return {
    ...base,
    role: membership.role as AuthContext['role'],
    membershipId: membership._id,
    organizationId: membership.organizationId,
    organizationName: organization.name,
    organizationType: organization.type as AuthContext['organizationType'],
    permissions: resolvePermissions(membership.role as never, membership.delegations),
  };
}

export async function selectMembership(sessionId: string, membershipId: string): Promise<void> {
  await SessionModel.updateOne({ _id: sessionId }, { $set: { membershipId } });
}

export async function revokeSession(sessionId: string): Promise<void> {
  await SessionModel.updateOne({ _id: sessionId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

/** Ferme toutes les sessions d'une personne, sauf eventuellement la session courante. */
export async function revokeAllForUser(userId: string, exceptSessionId?: string, session?: ClientSession): Promise<number> {
  const filter: Record<string, unknown> = { userId, revokedAt: null };
  if (exceptSessionId) filter._id = { $ne: exceptSessionId };
  const res = await SessionModel.updateMany(filter, { $set: { revokedAt: new Date() } }, { session });
  return res.modifiedCount ?? 0;
}

/** Ferme les sessions ouvertes dans UNE organisation (suspension par le patron, ACC-01). */
export async function revokeAllForMembership(membershipId: string, session?: ClientSession): Promise<number> {
  const res = await SessionModel.updateMany(
    { membershipId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
    { session },
  );
  return res.modifiedCount ?? 0;
}

/** Ferme les sessions de PLUSIEURS affectations (suspension d'une organisation entiere). */
export async function revokeAllForMemberships(membershipIds: string[], session?: ClientSession): Promise<number> {
  if (membershipIds.length === 0) return 0;
  const res = await SessionModel.updateMany(
    { membershipId: { $in: membershipIds }, revokedAt: null },
    { $set: { revokedAt: new Date() } },
    { session },
  );
  return res.modifiedCount ?? 0;
}

/** Compte les sessions ouvertes d'une affectation (ecran de detail d'un compte). */
export async function countActiveForMembership(membershipId: string): Promise<number> {
  return SessionModel.countDocuments({
    membershipId,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });
}
