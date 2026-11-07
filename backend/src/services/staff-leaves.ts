import type { NextRequest } from 'next/server';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { AuditAction } from '../lib/audit-actions';
import { AppError, Errors } from '../lib/errors';
import { Permission } from '../lib/permissions';
import { clientIp } from '../lib/request-info';
import {
  LeaveStatus,
  LeaveType,
  ShiftStatus,
  addDays,
  dateInTz,
  daysInclusive,
  isDateStr,
  paidLeaveBalance,
  rangesOverlap,
  type LeaveBalance,
} from '../lib/staff-core';
import type { LeaveDecisionDto, LeaveRequestDto, LeavesQueryDto } from '../dto/staff.dto';
import { StaffLeaveModel, StaffShiftModel, type StaffLeave } from '../models/staff';
import { leaveDecisionMessage, leaveRequestMessage } from '../lib/push-core';
import { recordAudit } from './audit';
import { notifyMembership, notifyPatrons } from './push';
import { loadTeam, orgTimezone, requireMember } from './staff';
import { visibleMembership } from './staff-planning';

export interface LeaveView {
  id: string;
  membershipId: string;
  memberName: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  decidedByName: string | null;
  decidedAt: Date | null;
  decisionNote: string | null;
  createdAt: Date;
  /** Services encore planifies pendant ce conge : a reaffecter (calcule a la demande). */
  conflictingShifts?: number;
}

const MAX_LEAVE_DAYS = 60;

function toLeaveView(l: StaffLeave & { _id: string }, names: Map<string, string>): LeaveView {
  return {
    id: String(l._id),
    membershipId: l.membershipId,
    memberName: names.get(l.membershipId) ?? 'Employé retiré',
    type: l.type as LeaveType,
    startDate: l.startDate,
    endDate: l.endDate,
    days: l.days,
    reason: l.reason ?? null,
    status: l.status as LeaveStatus,
    decidedByName: l.decidedByName ?? null,
    decidedAt: l.decidedAt ?? null,
    decisionNote: l.decisionNote ?? null,
    createdAt: l.createdAt,
  };
}

async function countConflictingShifts(organizationId: string, membershipId: string, from: string, to: string): Promise<number> {
  return StaffShiftModel.countDocuments({
    organizationId,
    membershipId,
    status: ShiftStatus.PLANNED,
    date: { $gte: from, $lte: to },
  });
}

async function findOverlappingLeave(
  organizationId: string,
  membershipId: string,
  period: { startDate: string; endDate: string },
  ignoreId?: string,
): Promise<{ startDate: string; endDate: string } | null> {
  const mine = await StaffLeaveModel.find({
    organizationId,
    membershipId,
    status: { $in: [LeaveStatus.PENDING, LeaveStatus.APPROVED] },
    ...(ignoreId ? { _id: { $ne: ignoreId } } : {}),
  }).lean();
  return mine.find((l) => rangesOverlap(l.startDate, l.endDate, period.startDate, period.endDate)) ?? null;
}

/** GET /staff/leaves — demandes (STAFF_SELF : les miennes ; STAFF_READ : toute l'equipe). */
export async function listLeaves(auth: OrganizationAuthContext, query: LeavesQueryDto): Promise<LeaveView[]> {
  const membershipId = visibleMembership(auth, query.membershipId);
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (membershipId) filter.membershipId = membershipId;
  if (query.status) filter.status = query.status;
  if (query.from && !isDateStr(query.from)) throw new AppError(400, 'VALIDATION_ERROR', 'Date invalide.', { from: 'Date invalide.' });
  if (query.to && !isDateStr(query.to)) throw new AppError(400, 'VALIDATION_ERROR', 'Date invalide.', { to: 'Date invalide.' });
  // Un conge apparait s'il touche la periode demandee.
  if (query.to) filter.startDate = { $lte: query.to };
  if (query.from) filter.endDate = { $gte: query.from };

  const [leaves, team] = await Promise.all([
    StaffLeaveModel.find(filter).sort({ startDate: -1, createdAt: -1 }).limit(300).lean(),
    loadTeam(auth.organizationId),
  ]);
  const names = new Map(team.map((m) => [m.membershipId, m.name]));
  return leaves.map((l) => toLeaveView(l as StaffLeave & { _id: string }, names));
}

/**
 * POST /staff/leaves — je demande un conge (STAFF_SELF). La demande est toujours faite pour
 * MOI : l'employe vient de la session. Le patron dirige : il ne demande pas de conge (il valide
 * ceux de son equipe), la demande lui est donc refusee.
 */
export async function requestLeave(auth: OrganizationAuthContext, dto: LeaveRequestDto, req: NextRequest): Promise<LeaveView> {
  if (auth.permissions.includes(Permission.STAFF_MANAGE)) {
    throw Errors.forbidden('Le patron ne fait pas de demande de congé : il valide celles de son équipe.');
  }
  const membershipId = auth.membershipId;
  const fields: Record<string, string> = {};
  if (!isDateStr(dto.startDate)) fields.startDate = 'Date invalide.';
  if (!isDateStr(dto.endDate)) fields.endDate = 'Date invalide.';
  if (Object.keys(fields).length) throw new AppError(400, 'VALIDATION_ERROR', 'Certains champs sont invalides.', fields);
  if (dto.endDate < dto.startDate) {
    throw new AppError(400, 'VALIDATION_ERROR', 'La date de fin doit être après la date de début.', { endDate: 'Doit être après la date de début.' });
  }
  const days = daysInclusive(dto.startDate, dto.endDate);
  if (days > MAX_LEAVE_DAYS) {
    throw new AppError(400, 'VALIDATION_ERROR', `Un congé ne peut pas dépasser ${MAX_LEAVE_DAYS} jours.`, { endDate: 'Période trop longue.' });
  }

  const today = dateInTz(new Date(), await orgTimezone(auth.organizationId));
  // Un arret maladie peut etre declare apres coup (30 jours) ; les autres conges se demandent a l'avance.
  const earliest = dto.type === LeaveType.MALADIE ? addDays(today, -30) : today;
  if (dto.startDate < earliest) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      dto.type === LeaveType.MALADIE ? "Un arrêt maladie ne peut pas être déclaré plus de 30 jours après son début." : 'Un congé se demande à l\'avance : la date de début est passée.',
      { startDate: 'Date trop ancienne.' },
    );
  }

  if (dto.type === LeaveType.CONGE_PAYE) {
    const member = await requireMember(auth.organizationId, membershipId);
    const year = Number(dto.startDate.slice(0, 4));
    const balance = await balanceOf(auth.organizationId, membershipId, member.annualLeaveDays, year);
    if (days > balance.remaining) {
      throw new AppError(400, 'VALIDATION_ERROR', `Solde insuffisant : il vous reste ${balance.remaining} jour(s) de congé payé pour ${year} (${days} demandé(s)).`, { endDate: 'Solde de congés insuffisant.' });
    }
  }

  const overlap = await findOverlappingLeave(auth.organizationId, membershipId, dto);
  if (overlap) {
    throw Errors.conflict('LEAVE_OVERLAP', `Vous avez déjà une demande du ${overlap.startDate} au ${overlap.endDate} qui chevauche cette période.`);
  }

  const created = await StaffLeaveModel.create({
    organizationId: auth.organizationId,
    membershipId,
    type: dto.type,
    startDate: dto.startDate,
    endDate: dto.endDate,
    days,
    reason: dto.reason?.trim() || null,
    status: LeaveStatus.PENDING,
    decidedByUserId: null,
    decidedByName: null,
    decidedAt: null,
    decisionNote: null,
  });
  // Deux demandes envoyees en meme temps passent toutes les deux la verification : celle qui
  // voit l'autre apres coup se retire (au pire les deux, jamais deux conges qui se chevauchent).
  if (await findOverlappingLeave(auth.organizationId, membershipId, dto, String(created._id))) {
    await StaffLeaveModel.deleteOne({ _id: created._id });
    throw Errors.conflict('LEAVE_OVERLAP', 'Une autre demande vient d\'être envoyée sur cette période. Réessayez.');
  }
  const view = toLeaveView(created.toObject() as StaffLeave & { _id: string }, new Map([[membershipId, `${auth.firstName} ${auth.lastName}`]]));
  view.conflictingShifts = await countConflictingShifts(auth.organizationId, membershipId, dto.startDate, dto.endDate);
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.STAFF_LEAVE_REQUESTED,
    target: { type: 'StaffLeave', id: view.id, label: `${view.memberName} · ${dto.startDate} → ${dto.endDate}` },
    details: { type: dto.type, days },
    ip: clientIp(req),
  });
  // Notification push au patron (sans attendre, sans jamais bloquer la demande).
  void notifyPatrons(auth.organizationId, leaveRequestMessage({ memberName: view.memberName, startDate: dto.startDate, endDate: dto.endDate }));
  return view;
}

/** POST /staff/leaves/:id/approve|reject — decision du patron (STAFF_MANAGE). Une seule decision possible. */
export async function decideLeave(
  auth: OrganizationAuthContext,
  id: string,
  decision: typeof LeaveStatus.APPROVED | typeof LeaveStatus.REJECTED,
  dto: LeaveDecisionDto,
  req: NextRequest,
): Promise<LeaveView> {
  const note = dto.decisionNote?.trim() || null;
  if (decision === LeaveStatus.REJECTED && (!note || note.length < 3)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Indiquez la raison du refus.', { decisionNote: 'Indiquez la raison du refus.' });
  }
  const current = await StaffLeaveModel.findOne({ _id: id, organizationId: auth.organizationId }).lean();
  if (!current) throw Errors.notFound('Demande de congé introuvable.');
  if (current.membershipId === auth.membershipId) throw Errors.forbidden('Vous ne pouvez pas décider de votre propre demande.');

  // Mise a jour conditionnelle : si deux responsables cliquent en meme temps, un seul gagne.
  const done = await StaffLeaveModel.findOneAndUpdate(
    { _id: id, organizationId: auth.organizationId, status: LeaveStatus.PENDING },
    {
      $set: {
        status: decision,
        decidedByUserId: auth.userId,
        decidedByName: `${auth.firstName} ${auth.lastName}`,
        decidedAt: new Date(),
        decisionNote: note,
      },
    },
    { returnDocument: 'after' },
  ).lean();
  if (!done) throw Errors.conflict('LEAVE_ALREADY_DECIDED', 'Cette demande a déjà été traitée ou annulée.');

  const team = await loadTeam(auth.organizationId);
  const names = new Map(team.map((m) => [m.membershipId, m.name]));
  const view = toLeaveView(done as StaffLeave & { _id: string }, names);
  if (decision === LeaveStatus.APPROVED) {
    view.conflictingShifts = await countConflictingShifts(auth.organizationId, done.membershipId, done.startDate, done.endDate);
  }
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: decision === LeaveStatus.APPROVED ? AuditAction.STAFF_LEAVE_APPROVED : AuditAction.STAFF_LEAVE_REJECTED,
    target: { type: 'StaffLeave', id, label: `${view.memberName} · ${done.startDate} → ${done.endDate}` },
    details: { days: done.days, note, conflictingShifts: view.conflictingShifts ?? null },
    ip: clientIp(req),
  });
  // Notification push a l'employe (sans le motif : il s'affiche sur un ecran verrouille).
  void notifyMembership(
    auth.organizationId,
    done.membershipId,
    leaveDecisionMessage({ approved: decision === LeaveStatus.APPROVED, startDate: done.startDate, endDate: done.endDate }),
  );
  return view;
}

/**
 * POST /staff/leaves/:id/cancel — annulation d'une demande en attente ou d'un conge valide pas
 * encore commence. Patron compris : annuler un conge deja pris reecrirait l'historique et
 * transformerait ces jours en absences apres coup.
 */
export async function cancelLeave(auth: OrganizationAuthContext, id: string, req: NextRequest): Promise<LeaveView> {
  const current = await StaffLeaveModel.findOne({ _id: id, organizationId: auth.organizationId }).lean();
  if (!current) throw Errors.notFound('Demande de congé introuvable.');
  const manager = auth.permissions.includes(Permission.STAFF_MANAGE);
  const own = current.membershipId === auth.membershipId;
  if (!manager && !own) throw Errors.notFound('Demande de congé introuvable.');

  const today = dateInTz(new Date(), await orgTimezone(auth.organizationId));
  if (current.status === LeaveStatus.APPROVED && current.startDate <= today) {
    throw Errors.conflict(
      'LEAVE_STARTED',
      manager ? 'Ce congé a déjà commencé : il ne peut plus être annulé.' : 'Ce congé a déjà commencé : contactez votre responsable pour le modifier.',
    );
  }
  // La regle est aussi dans le filtre : elle tient meme si le conge change entre-temps.
  const done = await StaffLeaveModel.findOneAndUpdate(
    {
      _id: id,
      organizationId: auth.organizationId,
      $or: [{ status: LeaveStatus.PENDING }, { status: LeaveStatus.APPROVED, startDate: { $gt: today } }],
    },
    { $set: { status: LeaveStatus.CANCELLED } },
    { returnDocument: 'after' },
  ).lean();
  if (!done) throw Errors.conflict('LEAVE_ALREADY_CLOSED', 'Cette demande est déjà refusée ou annulée.');

  const team = await loadTeam(auth.organizationId);
  const view = toLeaveView(done as StaffLeave & { _id: string }, new Map(team.map((m) => [m.membershipId, m.name])));
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.STAFF_LEAVE_CANCELLED,
    target: { type: 'StaffLeave', id, label: `${view.memberName} · ${done.startDate} → ${done.endDate}` },
    details: { previousStatus: current.status },
    ip: clientIp(req),
  });
  return view;
}

/** Une decision n'est notifiee que pendant ce delai : au-dela, elle appartient a l'historique. */
const NOTIFICATION_DAYS = 30;

function unreadDecisionFilter(auth: OrganizationAuthContext) {
  return {
    organizationId: auth.organizationId,
    membershipId: auth.membershipId,
    status: { $in: [LeaveStatus.APPROVED, LeaveStatus.REJECTED] },
    decidedAt: { $gte: new Date(Date.now() - NOTIFICATION_DAYS * 24 * 3600 * 1000) },
    decisionSeenAt: null,
  };
}

/** GET /staff/notifications — decisions sur MES conges que je n'ai pas encore vues (STAFF_SELF). */
export async function listLeaveNotifications(auth: OrganizationAuthContext): Promise<LeaveView[]> {
  const rows = await StaffLeaveModel.find(unreadDecisionFilter(auth)).sort({ decidedAt: -1 }).limit(20).lean();
  const names = new Map([[auth.membershipId, `${auth.firstName} ${auth.lastName}`]]);
  return rows.map((l) => toLeaveView(l as StaffLeave & { _id: string }, names));
}

/** POST /staff/notifications/read — je marque mes decisions comme lues (jamais celles d'un autre). */
export async function markLeaveNotificationsRead(auth: OrganizationAuthContext): Promise<{ marked: number }> {
  const done = await StaffLeaveModel.updateMany(unreadDecisionFilter(auth), { $set: { decisionSeenAt: new Date() } });
  return { marked: done.modifiedCount };
}

/**
 * Solde de conges payes d'une personne (demandes en attente deja deduites).
 * shortcut: deux demandes envoyees a la meme seconde peuvent depasser le solde ensemble ;
 * le patron le voit au moment de valider. A verrouiller par personne si cela devient un probleme.
 */
async function balanceOf(organizationId: string, membershipId: string, allowance: number, year: number): Promise<LeaveBalance> {
  const leaves = await StaffLeaveModel.find({
    organizationId,
    membershipId,
    type: LeaveType.CONGE_PAYE,
    status: { $in: [LeaveStatus.APPROVED, LeaveStatus.PENDING] },
    startDate: { $gte: `${year}-01-01`, $lte: `${year}-12-31` },
  }).lean();
  return paidLeaveBalance(leaves, membershipId, allowance, year);
}

export interface LeaveBalanceView extends LeaveBalance {
  membershipId: string;
  memberName: string;
}

/** GET /staff/leaves/balances — soldes de l'annee (STAFF_SELF : le mien ; STAFF_READ : toute l'equipe). */
export async function listLeaveBalances(auth: OrganizationAuthContext): Promise<LeaveBalanceView[]> {
  const year = Number(dateInTz(new Date(), await orgTimezone(auth.organizationId)).slice(0, 4));
  const only = visibleMembership(auth);
  const team = (await loadTeam(auth.organizationId)).filter((m) => (only ? m.membershipId === only : m.role !== 'PATRON'));
  const leaves = await StaffLeaveModel.find({
    organizationId: auth.organizationId,
    membershipId: { $in: team.map((m) => m.membershipId) },
    type: LeaveType.CONGE_PAYE,
    status: { $in: [LeaveStatus.APPROVED, LeaveStatus.PENDING] },
    startDate: { $gte: `${year}-01-01`, $lte: `${year}-12-31` },
  }).lean();
  return team.map((m) => ({ membershipId: m.membershipId, memberName: m.name, ...paidLeaveBalance(leaves, m.membershipId, m.annualLeaveDays, year) }));
}
