/**
 * Helpers d'autorisation pour les route handlers.
 * - requireAuth : session validee (sinon 401) ;
 * - requireOrganization : session AVEC organisation active (sinon 401/403) ;
 * - requirePermission : permission requise dans le catalogue (sinon 403).
 * Port fidele de la logique des gardes NestJS (AuthContext toujours recalcule
 * depuis la base : une suspension prend effet immediatement).
 */
import type { NextRequest } from 'next/server';
import type { AuthContext, OrganizationAuthContext } from './auth-context';
import type { Permission } from './permissions';
import { AppError, Errors } from './errors';
import { readToken, resolveSession } from '../services/session';

/** Lit la session depuis la requete. Retourne AuthContext | 'suspended' | null. */
export async function loadAuth(req: NextRequest) {
  const token = readToken(req);
  if (!token) return null;
  return resolveSession(token);
}

/** Session obligatoire. Lance 401 si absente ou suspendue. */
export async function requireAuth(req: NextRequest): Promise<AuthContext> {
  const auth = await loadAuth(req);
  if (!auth) throw Errors.unauthenticated();
  if (auth === 'suspended') throw Errors.accessSuspended();
  return auth;
}

/**
 * Session CLIENT obligatoire (compte de la table users avec accountType CLIENT).
 * Une session d'equipe est refusée : les donnees client ne sont jamais ouvertes
 * a un compte staff, et inversement.
 */
export async function requireClient(req: NextRequest): Promise<AuthContext> {
  const auth = await requireAuth(req);
  if (auth.accountType !== 'CLIENT') throw Errors.forbidden("Ce compte n'est pas un compte client.");
  return auth;
}

/**
 * Session EQUIPE obligatoire (accountType STAFF) — miroir exact de
 * requireClient. Un compte client est refuse pour les vues et notifications
 * d'equipe (jamais 403 sur la donnee d'autrui : la garde porte sur le type
 * de compte de l'appelant, pas sur une ressource).
 */
export async function requireStaff(req: NextRequest): Promise<AuthContext> {
  const auth = await requireAuth(req);
  if (auth.accountType !== 'STAFF') throw Errors.forbidden("Ce compte n'est pas un compte d'équipe.");
  return auth;
}

/** Session AVEC organisation active : toute route metier l'exige (filtre organizationId). */
export async function requireOrganization(req: NextRequest): Promise<OrganizationAuthContext> {
  const auth = await requireAuth(req);
  if (!auth.organizationId) throw Errors.forbidden("Choisissez d'abord une organisation.");
  return auth as OrganizationAuthContext;
}

/** Permission verifiee cote serveur (le masquage des boutons cote client ne compte pas). */
export function requirePermission(auth: AuthContext, ...permissions: Permission[]): void {
  for (const permission of permissions) {
    if (!auth.permissions.includes(permission)) throw Errors.forbidden();
  }
}

/** Session + permissions (sans exigence d'organisation) — equivalent de @RequirePermission sur route ouverte. */
export async function requirePermissionAuth(req: NextRequest, ...permissions: Permission[]): Promise<AuthContext> {
  const auth = await requireAuth(req);
  requirePermission(auth, ...permissions);
  return auth;
}

/** Session + organisation + permissions — le garde courant des routes metier. */
export async function requireOrgPermission(
  req: NextRequest,
  ...permissions: Permission[]
): Promise<OrganizationAuthContext> {
  const auth = await requireOrganization(req);
  requirePermission(auth, ...permissions);
  return auth;
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Parametre :id en UUID v4 (equivalent ParseUUIDPipe) — sinon 400. */
export function assertUuid(value: string): string {
  if (!UUID_V4.test(value)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Identifiant invalide.', { id: 'Identifiant invalide.' });
  }
  return value;
}
