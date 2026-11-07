import type { NextRequest } from 'next/server';
import type { AuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import { ROLE_LABELS } from '../lib/permissions';
import { clientIp } from '../lib/request-info';
import { AuditAction } from '../lib/audit-actions';
import { DEFAULT_TIMEZONE } from '../lib/settings.defaults';
import type { ChangePasswordDto } from '../dto/change-password.dto';
import type { LoginDto } from '../dto/login.dto';
import { recordAudit } from './audit';
import { assertLoginAllowed, recordLoginAttempt } from './login-throttle';
import { hashPassword, verifyPassword } from './password';
import {
  createSession,
  readToken,
  revokeAllForUser,
  revokeSession,
  resolveSession,
  selectMembership,
} from './session';
import { withTransaction } from './transaction';
import { MembershipModel, MembershipStatus, type Membership } from '../models/membership';
import { OrganizationModel, OrganizationStatus, type Organization } from '../models/organization';
import { RegistrationModel } from '../models/registration';
import { RestaurantSettingsModel } from '../models/restaurant-settings';
import { UserModel } from '../models/user';

export interface MembershipSummary {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  organizationType: string;
  role: string;
  roleLabel: string;
}

/** Ce que le client recoit : le contexte (sans l'id de session) et les organisations possibles. */
export interface MeResponse {
  user: Omit<AuthContext, 'sessionId'> & { roleLabel: string | null };
  /** Fuseau d'affichage des dates : celui du restaurant actif, sinon celui par defaut. */
  timezone: string;
  memberships: MembershipSummary[];
  needsOrganizationChoice: boolean;
}

const INVALID_CREDENTIALS = () =>
  // Meme message que l'e-mail existe ou non : on ne revele pas quels comptes existent.
  new AppError(401, 'INVALID_CREDENTIALS', 'E-mail ou mot de passe incorrect.');

function isUsable(row: { membership: Membership; organization: Organization }): boolean {
  return row.membership.status === MembershipStatus.ACTIVE && row.organization.status === OrganizationStatus.ACTIVE;
}

async function loadMemberships(userId: string): Promise<Array<{ membership: Membership; organization: Organization }>> {
  const memberships = await MembershipModel.find({ userId }).sort({ createdAt: 1 });
  if (memberships.length === 0) return [];
  const orgs = await OrganizationModel.find({ _id: { $in: memberships.map((m) => m.organizationId) } });
  const byId = new Map(orgs.map((o) => [o._id.toString(), o] as const));
  const out: Array<{ membership: Membership; organization: Organization }> = [];
  for (const membership of memberships) {
    const organization = byId.get(membership.organizationId);
    if (organization) out.push({ membership, organization });
  }
  return out;
}

/** Contexte public (sans sessionId) : identique au `me` NestJS. */
export async function me(auth: AuthContext): Promise<MeResponse> {
  const { sessionId: _ignored, ...user } = auth;
  const memberships = auth.isPlatformAdmin ? [] : (await loadMemberships(auth.userId)).filter(isUsable);
  const settings = auth.organizationId ? await RestaurantSettingsModel.findById(auth.organizationId).lean() : null;
  return {
    user: { ...user, roleLabel: auth.role ? ROLE_LABELS[auth.role] : null },
    timezone: settings?.timezone ?? DEFAULT_TIMEZONE,
    memberships: memberships.map((m) => ({
      membershipId: m.membership._id,
      organizationId: m.membership.organizationId,
      organizationName: m.organization.name,
      organizationType: m.organization.type,
      role: m.membership.role,
      roleLabel: ROLE_LABELS[m.membership.role as never],
    })),
    // Un compte CLIENT (espace client) n'a aucune organisation a choisir :
    // il n'a aucun membership et aucun droit equipe.
    needsOrganizationChoice: auth.accountType !== 'CLIENT' && !auth.isPlatformAdmin && !auth.organizationId,
  };
}

/**
 * Connexion. Renvoie le jeton EN CLAIR au route handler (cookie httpOnly).
 * Port fidele de backend/src/auth/auth.service.ts#login.
 */
export async function login(
  dto: LoginDto,
  req: NextRequest,
): Promise<{ body: MeResponse; token: string }> {
  const ip = clientIp(req);
  await assertLoginAllowed(dto.email, ip);

  // passwordHash est `select: false` : on le re-explicite pour la verification.
  const user = await UserModel.findOne({ email: dto.email }).select('+passwordHash');

  const valid = await verifyPassword(dto.password, user?.passwordHash);
  if (!user || !valid) {
    await recordLoginAttempt(dto.email, user?._id ?? null, ip, false);
    throw INVALID_CREDENTIALS();
  }
  await recordLoginAttempt(dto.email, user._id, ip, true);

  // Le message precis n'est donne qu'apres un mot de passe correct.
  return openSession(user, req, 'PASSWORD');
}

type SessionUser = { _id: string; email: string; isActive: boolean; isPlatformAdmin: boolean; accountType?: string | null; registrationId?: string | null; authVersion?: number | null };

/**
 * Ouvre une session pour une identite deja prouvee (mot de passe ou signature
 * MetaMask) : memes controles d'acces et meme journal dans les deux cas.
 */
export async function openSession(
  user: SessionUser,
  req: NextRequest,
  method: 'PASSWORD' | 'METAMASK',
  details?: Record<string, unknown>,
): Promise<{ body: MeResponse; token: string }> {
  const ip = clientIp(req);
  if (!user.isActive) throw Errors.accessSuspended();
  if (user.registrationId && !(await RegistrationModel.exists({ _id: user.registrationId, status: 'ACTIVE' }))) {
    throw new AppError(403, 'ONBOARDING_REQUIRED', "Votre inscription n'est pas encore activée.");
  }

  // Compte CLIENT (espace client, meme table users) : aucune organisation ni
  // permission equipe. La session s'ouvre SANS membership (membershipId null),
  // ce qui laisse toutes les routes metier fermées par les gardes existants.
  if (user.accountType === 'CLIENT') {
    const { token } = await createSession(user._id, null, req, user.authVersion ?? 0);
    await UserModel.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
    const clientAuth = await resolveSession(token);
    if (!clientAuth || clientAuth === 'suspended') throw Errors.unauthenticated();
    await recordAudit({
      auth: clientAuth,
      organizationId: null,
      action: AuditAction.LOGIN,
      target: { type: 'USER', id: user._id, label: user.email },
      ip,
    });
    return { body: await me(clientAuth), token };
  }

  let membershipId: string | null = null;
  if (!user.isPlatformAdmin) {
    const all = await loadMemberships(user._id);
    const usable = all.filter(isUsable);
    if (usable.length === 0) {
      const pending = all.some((m) => m.organization.status === OrganizationStatus.PENDING);
      throw new AppError(
        403,
        pending ? 'ORGANIZATION_PENDING' : 'NO_ACTIVE_ACCESS',
        pending
          ? "Votre organisation est en attente d'activation par l'administrateur."
          : "Aucun accès actif n'est associé à ce compte.",
      );
    }
    // Une seule organisation : on la choisit automatiquement. Plusieurs : la personne choisit.
    if (usable.length === 1) membershipId = usable[0].membership._id;
  }

  const { token } = await createSession(user._id, membershipId, req, user.authVersion ?? 0);
  await UserModel.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });

  const auth = await resolveSession(token);
  if (!auth || auth === 'suspended') throw Errors.unauthenticated();
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.LOGIN,
    target: { type: 'USER', id: user._id, label: user.email },
    ...(method === 'METAMASK' ? { details: { method, ...details } } : {}),
    ip,
  });
  return { body: await me(auth), token };
}

/** Deconnexion : revoque la session (si validee) puis le cookie est efface par le route handler. */
export async function logout(auth: AuthContext | undefined, req: NextRequest): Promise<void> {
  if (!auth) return;
  await revokeSession(auth.sessionId);
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.LOGOUT,
    target: { type: 'USER', id: auth.userId, label: auth.email },
    ip: clientIp(req),
  });
}

export async function selectOrganization(auth: AuthContext, membershipId: string, req: NextRequest): Promise<MeResponse> {
  // L'affectation doit appartenir a la personne connectee ET etre utilisable :
  // sinon on pourrait "choisir" l'organisation de quelqu'un d'autre.
  const membership = await MembershipModel.findOne({ _id: membershipId, userId: auth.userId });
  const organization = membership ? await OrganizationModel.findById(membership.organizationId) : null;
  if (!membership || !organization || !isUsable({ membership, organization })) {
    throw Errors.forbidden("Vous n'avez pas accès à cette organisation.");
  }

  await selectMembership(auth.sessionId, membership._id);
  // Re-resout AVEC le jeton de la requete : meme chemin que n'importe quelle requete suivante.
  const token = readToken(req);
  const updated = token ? await resolveSession(token) : null;
  if (!updated || updated === 'suspended') throw Errors.unauthenticated();
  await recordAudit({
    auth: updated,
    organizationId: membership.organizationId,
    action: AuditAction.ORGANIZATION_SELECTED,
    target: { type: 'ORGANIZATION', id: membership.organizationId, label: organization.name },
    ip: clientIp(req),
  });
  return me(updated);
}

export async function changePassword(
  auth: AuthContext,
  dto: ChangePasswordDto,
  req: NextRequest,
): Promise<{ revokedSessions: number }> {
  const user = await UserModel.findById(auth.userId).select('+passwordHash');
  if (!user) throw Errors.unauthenticated();

  if (!(await verifyPassword(dto.currentPassword, user.passwordHash))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Certains champs sont invalides.', {
      currentPassword: 'Le mot de passe actuel est incorrect.',
    });
  }
  if (dto.currentPassword === dto.newPassword) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Certains champs sont invalides.', {
      newPassword: "Le nouveau mot de passe doit être différent de l'actuel.",
    });
  }

  const newHash = await hashPassword(dto.newPassword);
  // Une seule transaction : nouveau mot de passe + fermeture des autres sessions + historique.
  return withTransaction(async (session) => {
    // Condition sur l'ancien hash : n'ecrase pas une recuperation simultanee ; invalide aussi les liens de recuperation en cours.
    const changed = await UserModel.updateOne(
      { _id: auth.userId, passwordHash: user.passwordHash },
      {
        $set: { passwordHash: newHash, mustChangePassword: false },
        $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 },
      },
      { session },
    );
    if (!changed.modifiedCount) throw Errors.unauthenticated();
    const revokedSessions = await revokeAllForUser(auth.userId, auth.sessionId, session);
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.PASSWORD_CHANGED,
        target: { type: 'USER', id: auth.userId, label: auth.email },
        details: { otherSessionsClosed: revokedSessions },
        ip: clientIp(req),
      },
      session,
    );
    return { revokedSessions };
  });
}
