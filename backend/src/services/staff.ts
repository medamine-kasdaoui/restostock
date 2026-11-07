import type { NextRequest } from 'next/server';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { AuditAction } from '../lib/audit-actions';
import { AppError, Errors } from '../lib/errors';
import { MembershipRole, ROLE_LABELS } from '../lib/permissions';
import { clientIp } from '../lib/request-info';
import { DEFAULT_TIMEZONE } from '../lib/settings.defaults';
import { ContractType, StaffPosition, STAFF_RULES, isDateStr } from '../lib/staff-core';
import type { StaffProfileDto } from '../dto/staff.dto';
import { MembershipModel, MembershipStatus } from '../models/membership';
import { RestaurantSettingsModel } from '../models/restaurant-settings';
import { StaffProfileModel } from '../models/staff';
import { UserModel } from '../models/user';
import { recordAudit } from './audit';
import { isDuplicateKey } from './transaction';

/**
 * Gestion du personnel (membre 1) — base commune : equipe, fiches, fuseau horaire.
 * Chaque requete est filtree par auth.organizationId (issu de la session) ; les
 * identifiants d'employes recus du navigateur sont TOUJOURS reverifies ici.
 */

/** Roles qui font partie du personnel d'un restaurant. */
export const STAFF_ROLES: readonly MembershipRole[] = [
  MembershipRole.PATRON,
  MembershipRole.CHEF,
  MembershipRole.CAISSIER,
  MembershipRole.LIVREUR,
  MembershipRole.PERSONNEL,
];

/** Personnel soumis au pointage : le patron dirige et ne pointe pas (ni retard ni absence pour lui). */
export function isClockedRole(role: string): boolean {
  return role !== MembershipRole.PATRON;
}

/** Poste propose tant qu'aucune fiche n'a ete remplie. */
const DEFAULT_POSITION: Record<string, StaffPosition> = {
  PATRON: StaffPosition.DIRECTION,
  CHEF: StaffPosition.CUISINE,
  CAISSIER: StaffPosition.CAISSE,
  LIVREUR: StaffPosition.LIVRAISON,
};

export interface ProfileView {
  position: StaffPosition;
  contractType: ContractType;
  hireDate: string | null;
  weeklyHours: number;
  annualLeaveDays: number | null;
  notes: string | null;
}

export interface TeamMemberView {
  membershipId: string;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  role: MembershipRole;
  roleLabel: string;
  /** ACTIVE ou SUSPENDED (compte desactive par le patron : plus de planning possible). */
  status: string;
  /** Fiche remplie ? Sinon l'interface invite a la completer. */
  hasProfile: boolean;
  profile: ProfileView | null;
  /** Poste utilise par le planning : celui de la fiche, sinon deduit du role. */
  position: StaffPosition;
  weeklyHours: number;
  /** Jours de conge paye par an : ceux de la fiche, sinon la valeur par defaut. */
  annualLeaveDays: number;
}

export interface TeamMember extends TeamMemberView {
  name: string;
}

/** Fuseau IANA du restaurant (reglage), pour interpreter dates et heures. */
export async function orgTimezone(organizationId: string): Promise<string> {
  const settings = await RestaurantSettingsModel.findById(organizationId).select('timezone').lean();
  return settings?.timezone || DEFAULT_TIMEZONE;
}

/** Equipe du restaurant : affectations + comptes + fiches (trois requetes, pas de jointure). */
export async function loadTeam(organizationId: string): Promise<TeamMember[]> {
  const memberships = await MembershipModel.find({ organizationId, role: { $in: STAFF_ROLES } }).lean();
  if (memberships.length === 0) return [];
  const [users, profiles] = await Promise.all([
    UserModel.find({ _id: { $in: memberships.map((m) => m.userId) } }).lean(),
    StaffProfileModel.find({ organizationId, membershipId: { $in: memberships.map((m) => String(m._id)) } }).lean(),
  ]);
  const userById = new Map(users.map((u) => [String(u._id), u]));
  const profileByMember = new Map(profiles.map((p) => [p.membershipId, p]));

  const out: TeamMember[] = [];
  for (const m of memberships) {
    const user = userById.get(m.userId);
    if (!user) continue;
    const p = profileByMember.get(String(m._id));
    const profile: ProfileView | null = p
      ? {
          position: p.position as StaffPosition,
          contractType: p.contractType as ContractType,
          hireDate: p.hireDate ?? null,
          weeklyHours: p.weeklyHours,
          annualLeaveDays: p.annualLeaveDays ?? null,
          notes: p.notes ?? null,
        }
      : null;
    out.push({
      membershipId: String(m._id),
      userId: m.userId,
      firstName: user.firstName,
      lastName: user.lastName,
      name: `${user.firstName} ${user.lastName}`,
      email: user.email,
      phone: user.phone ?? null,
      role: m.role as MembershipRole,
      roleLabel: ROLE_LABELS[m.role as MembershipRole],
      status: m.status,
      hasProfile: !!p,
      profile,
      position: profile?.position ?? DEFAULT_POSITION[m.role] ?? StaffPosition.SALLE,
      weeklyHours: profile?.weeklyHours ?? STAFF_RULES.defaultWeeklyHours,
      annualLeaveDays: profile?.annualLeaveDays ?? STAFF_RULES.defaultAnnualLeaveDays,
    });
  }
  return out.sort((a, b) => a.lastName.localeCompare(b.lastName, 'fr') || a.firstName.localeCompare(b.firstName, 'fr'));
}

/**
 * Employe du restaurant actif designe par `membershipId`. 404 s'il appartient a un
 * autre restaurant (on ne revele pas son existence) ; 409 s'il est desactive et que
 * `activeOnly` est demande (on ne planifie pas une personne qui n'a plus acces).
 */
export async function requireMember(
  organizationId: string,
  membershipId: string,
  opts: { activeOnly?: boolean } = {},
): Promise<TeamMember> {
  const team = await loadTeam(organizationId);
  const found = team.find((m) => m.membershipId === membershipId);
  if (!found) throw Errors.notFound('Employé introuvable.');
  if (opts.activeOnly && found.status !== MembershipStatus.ACTIVE) {
    throw Errors.conflict('MEMBER_INACTIVE', `${found.name} est désactivé(e) : impossible de lui attribuer un planning.`);
  }
  return found;
}

export function toMemberView(m: TeamMember): TeamMemberView {
  const { name: _name, ...view } = m;
  void _name;
  return view;
}

/** GET /staff/team — equipe avec fiches (STAFF_READ). */
export async function listTeam(auth: OrganizationAuthContext): Promise<TeamMemberView[]> {
  return (await loadTeam(auth.organizationId)).map(toMemberView);
}

/** PUT /staff/team/:membershipId/profile — cree ou met a jour la fiche (STAFF_MANAGE). */
export async function saveProfile(
  auth: OrganizationAuthContext,
  membershipId: string,
  dto: StaffProfileDto,
  req: NextRequest,
): Promise<TeamMemberView> {
  const member = await requireMember(auth.organizationId, membershipId);
  if (dto.hireDate !== undefined && !isDateStr(dto.hireDate)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Certains champs sont invalides.', { hireDate: 'Date invalide.' });
  }
  const values = {
    position: dto.position,
    contractType: dto.contractType,
    hireDate: dto.hireDate ?? null,
    weeklyHours: dto.weeklyHours,
    annualLeaveDays: dto.annualLeaveDays ?? null,
    notes: dto.notes?.trim() || null,
  };
  const filter = { organizationId: auth.organizationId, membershipId };
  const existing = await StaffProfileModel.findOne(filter).lean();
  if (existing) {
    await StaffProfileModel.updateOne(filter, { $set: values });
  } else {
    try {
      await StaffProfileModel.create({ ...filter, ...values });
    } catch (error) {
      // Deux enregistrements simultanes : la cle unique en laisse passer un seul, l'autre met a jour.
      if (!isDuplicateKey(error)) throw error;
      await StaffProfileModel.updateOne(filter, { $set: values });
    }
  }
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.STAFF_PROFILE_SAVED,
    target: { type: 'StaffMember', id: membershipId, label: member.name },
    details: { before: existing ? { position: existing.position, contractType: existing.contractType, weeklyHours: existing.weeklyHours } : null, after: { position: values.position, contractType: values.contractType, weeklyHours: values.weeklyHours } },
    ip: clientIp(req),
  });
  return toMemberView(await requireMember(auth.organizationId, membershipId));
}
