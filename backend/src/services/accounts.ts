import type { ClientSession } from 'mongoose';
import { AppError, Errors } from '../lib/errors';
import { DELEGABLE_PERMISSIONS, type MembershipRole } from '../lib/permissions';
import type { AccountIdentityDto } from '../dto/account-identity.dto';
import { hashPassword } from './password';
import { MembershipModel, MembershipStatus, type Membership } from '../models/membership';
import { UserModel, type User } from '../models/user';

/**
 * Creation de compte partagee entre le patron (employes) et l'admin technique
 * (proprietaires d'organisation). A appeler DANS une transaction (`session`) :
 * compte + affectation sont crees ou annules ensemble.
 * Port fidele de backend/src/users/accounts.service.ts.
 */
export async function createWithMembership(
  session: ClientSession,
  identity: AccountIdentityDto,
  organizationId: string,
  role: MembershipRole,
  delegations: string[] = [],
): Promise<{ user: User; membership: Membership }> {
  const existing = await UserModel.findOne({ email: identity.email }).session(session);
  if (existing) {
    // P1 : pas d'invitation de comptes existants (evite de rattacher quelqu'un a son insu).
    throw Errors.conflict('EMAIL_TAKEN', 'Un compte existe déjà avec cette adresse e-mail.');
  }
  const [user] = await UserModel.create(
    [
      {
        email: identity.email,
        passwordHash: await hashPassword(identity.temporaryPassword),
        firstName: identity.firstName,
        lastName: identity.lastName,
        phone: identity.phone ?? null,
        isPlatformAdmin: false,
        isActive: true,
        mustChangePassword: true,
      },
    ],
    { session },
  );
  const [membership] = await MembershipModel.create(
    [
      {
        userId: user._id,
        organizationId,
        role,
        delegations: checkDelegations(role, delegations),
        status: MembershipStatus.ACTIVE,
      },
    ],
    { session },
  );
  return { user: user.toObject(), membership: membership.toObject() };
}

/** Refuse toute delegation hors de la liste blanche du role (sans corriger en silence). */
export function checkDelegations(role: MembershipRole, delegations: string[]): string[] {
  const allowed = (DELEGABLE_PERMISSIONS[role] ?? []) as readonly string[];
  const unique = [...new Set(delegations)];
  const refused = unique.filter((d) => !allowed.includes(d));
  if (refused.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Certains champs sont invalides.', {
      delegations: `Délégation non autorisée pour ce rôle : ${refused.join(', ')}.`,
    });
  }
  return unique.sort();
}
