import type { NextRequest } from 'next/server';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { AuditAction } from '../lib/audit-actions';
import { AppError, Errors } from '../lib/errors';
import { Permission } from '../lib/permissions';
import { clientIp } from '../lib/request-info';
import {
  LeaveStatus,
  ShiftStatus,
  StaffPosition,
  daysInclusive,
  findShiftConflict,
  isDateStr,
  isOnApprovedLeave,
  isTimeStr,
  plannedMinutesByMember,
  shiftMinutes,
  weekStart,
  addDays,
  type ServiceSlot,
  type ShiftLike,
} from '../lib/staff-core';
import type { BulkShiftsDto, CreateShiftDto, RangeQueryDto, UpdateShiftDto } from '../dto/staff.dto';
import { StaffLeaveModel, StaffShiftModel, type StaffShift } from '../models/staff';
import { recordAudit } from './audit';
import { loadTeam, requireMember, type TeamMember } from './staff';

export interface ShiftView {
  id: string;
  membershipId: string;
  memberName: string;
  date: string;
  startTime: string;
  endTime: string;
  minutes: number;
  position: StaffPosition;
  slot: ServiceSlot | null;
  status: string;
  note: string | null;
  /** Vrai si la personne a un conge valide ce jour-la (service a reaffecter). */
  onLeave: boolean;
}

export interface LeaveMarker {
  membershipId: string;
  memberName: string;
  startDate: string;
  endDate: string;
  type: string;
}

const MAX_RANGE_DAYS = 62;

/** Plage de dates validee (vrai calendrier, ordre, longueur maximale). */
export function assertRange(from: string, to: string): void {
  const fields: Record<string, string> = {};
  if (!isDateStr(from)) fields.from = 'Date invalide.';
  if (!isDateStr(to)) fields.to = 'Date invalide.';
  if (Object.keys(fields).length) throw new AppError(400, 'VALIDATION_ERROR', 'Certains champs sont invalides.', fields);
  if (from > to) throw new AppError(400, 'VALIDATION_ERROR', 'La date de début doit précéder la date de fin.', { to: 'Doit être après la date de début.' });
  if (daysInclusive(from, to) > MAX_RANGE_DAYS) {
    throw new AppError(400, 'VALIDATION_ERROR', `La période ne peut pas dépasser ${MAX_RANGE_DAYS} jours.`, { to: 'Période trop longue.' });
  }
}

/**
 * Qui peut voir quoi : le patron et le chef (STAFF_READ) voient toute l'equipe ; les autres
 * ne voient que leurs propres lignes, QUEL QUE SOIT le filtre demande.
 */
export function visibleMembership(auth: OrganizationAuthContext, requested?: string): string | undefined {
  if (auth.permissions.includes(Permission.STAFF_READ)) return requested || undefined;
  if (requested && requested !== auth.membershipId) throw Errors.forbidden();
  return auth.membershipId;
}

function toShiftView(s: StaffShift & { _id: string }, names: Map<string, string>, onLeave: boolean): ShiftView {
  return {
    id: String(s._id),
    membershipId: s.membershipId,
    memberName: names.get(s.membershipId) ?? 'Employé retiré',
    date: s.date,
    startTime: s.startTime,
    endTime: s.endTime,
    minutes: shiftMinutes(s.startTime, s.endTime),
    position: s.position as StaffPosition,
    slot: (s.slot as ServiceSlot | null) ?? null,
    status: s.status,
    note: s.note ?? null,
    onLeave,
  };
}

/** GET /staff/shifts?from&to — planning d'une periode (STAFF_SELF : le sien ; STAFF_READ : celui de l'equipe). */
export async function listShifts(
  auth: OrganizationAuthContext,
  query: RangeQueryDto,
): Promise<{ shifts: ShiftView[]; leaves: LeaveMarker[] }> {
  assertRange(query.from, query.to);
  const membershipId = visibleMembership(auth, query.membershipId);
  const filter: Record<string, unknown> = { organizationId: auth.organizationId, date: { $gte: query.from, $lte: query.to } };
  if (membershipId) filter.membershipId = membershipId;

  const leaveFilter: Record<string, unknown> = {
    organizationId: auth.organizationId,
    status: LeaveStatus.APPROVED,
    startDate: { $lte: query.to },
    endDate: { $gte: query.from },
  };
  if (membershipId) leaveFilter.membershipId = membershipId;

  const [shifts, leaves, team] = await Promise.all([
    StaffShiftModel.find(filter).sort({ date: 1, startTime: 1 }).limit(1000).lean(),
    StaffLeaveModel.find(leaveFilter).lean(),
    loadTeam(auth.organizationId),
  ]);
  const names = new Map(team.map((m) => [m.membershipId, m.name]));
  return {
    shifts: shifts.map((s) => toShiftView(s as StaffShift & { _id: string }, names, isOnApprovedLeave(leaves, s.membershipId, s.date))),
    leaves: leaves.map((l) => ({
      membershipId: l.membershipId,
      memberName: names.get(l.membershipId) ?? 'Employé retiré',
      startDate: l.startDate,
      endDate: l.endDate,
      type: l.type,
    })),
  };
}

function assertShiftFields(input: { date: string; startTime: string; endTime: string }): void {
  const fields: Record<string, string> = {};
  if (!isDateStr(input.date)) fields.date = 'Date invalide.';
  if (!isTimeStr(input.startTime)) fields.startTime = 'Heure invalide.';
  if (!isTimeStr(input.endTime)) fields.endTime = 'Heure invalide.';
  if (Object.keys(fields).length === 0 && shiftMinutes(input.startTime, input.endTime) <= 0) {
    fields.endTime = "L'heure de fin doit être différente de l'heure de début.";
  }
  if (Object.keys(fields).length === 0 && shiftMinutes(input.startTime, input.endTime) > 12 * 60) {
    fields.endTime = 'Un service ne peut pas dépasser 12 heures.';
  }
  if (Object.keys(fields).length) throw new AppError(400, 'VALIDATION_ERROR', 'Certains champs sont invalides.', fields);
}

/** Services de la veille, du jour et du lendemain : un service de nuit deborde sur le jour voisin. */
async function nearbyShifts(organizationId: string, input: { membershipId: string; date: string }): Promise<ShiftLike[]> {
  const shifts = await StaffShiftModel.find({
    organizationId,
    membershipId: input.membershipId,
    date: { $in: [addDays(input.date, -1), input.date, addDays(input.date, 1)] },
    status: ShiftStatus.PLANNED,
  }).lean();
  return shifts.map((s) => ({ ...s, _id: String(s._id) })) as ShiftLike[];
}

interface ValidatedShift {
  member: TeamMember;
  warnings: string[];
}

/** Regles communes a la creation et a la modification d'un service. */
async function validateShift(
  auth: OrganizationAuthContext,
  input: { membershipId: string; date: string; startTime: string; endTime: string },
  ignoreId?: string,
): Promise<ValidatedShift> {
  assertShiftFields(input);
  const member = await requireMember(auth.organizationId, input.membershipId, { activeOnly: true });

  const leave = await StaffLeaveModel.findOne({
    organizationId: auth.organizationId,
    membershipId: input.membershipId,
    status: LeaveStatus.APPROVED,
    startDate: { $lte: input.date },
    endDate: { $gte: input.date },
  }).lean();
  if (leave) throw Errors.conflict('ON_LEAVE', `${member.name} est en congé le ${input.date} (congé validé).`);

  const clash = findShiftConflict(await nearbyShifts(auth.organizationId, input), input, ignoreId);
  if (clash) {
    throw Errors.conflict('SHIFT_CONFLICT', `${member.name} a déjà un service le ${clash.date} de ${clash.startTime} à ${clash.endTime}.`);
  }

  // Avertissement (non bloquant) : depassement du volume hebdomadaire du contrat.
  const monday = weekStart(input.date);
  const week = await StaffShiftModel.find({
    organizationId: auth.organizationId,
    membershipId: input.membershipId,
    date: { $gte: monday, $lte: addDays(monday, 6) },
    status: ShiftStatus.PLANNED,
  }).lean();
  const others = (week as never[] as { _id: string; membershipId: string; date: string; startTime: string; endTime: string; status: string }[])
    .filter((s) => String(s._id) !== ignoreId);
  const minutes = (plannedMinutesByMember(others).get(input.membershipId) ?? 0) + shiftMinutes(input.startTime, input.endTime);
  const warnings: string[] = [];
  if (minutes > member.weeklyHours * 60) {
    warnings.push(`${member.name} dépasse son volume hebdomadaire (${Math.round((minutes / 60) * 10) / 10} h planifiées pour ${member.weeklyHours} h de contrat).`);
  }
  return { member, warnings };
}

/**
 * Deux ecritures simultanees peuvent passer toutes les deux la verification : on revérifie
 * apres l'ecriture. Celle qui voit un rival se retire. Si les deux se voient, les deux se
 * retirent (l'utilisateur reessaie) : jamais deux services qui se chevauchent.
 * Departager par identifiant ne suffit pas : la premiere peut avoir revérifie avant que
 * la seconde n'existe, et les deux restaient.
 */
async function hasRival(selfId: string, input: { organizationId: string; membershipId: string; date: string; startTime: string; endTime: string }): Promise<boolean> {
  return findShiftConflict(await nearbyShifts(input.organizationId, input), input, selfId) !== null;
}

const RACE_CONFLICT = 'Un autre service vient d\'être planifié sur ce créneau. Réessayez.';

async function insertShift(auth: OrganizationAuthContext, dto: CreateShiftDto): Promise<{ view: ShiftView; warnings: string[] }> {
  const { member, warnings } = await validateShift(auth, dto);
  const created = await StaffShiftModel.create({
    organizationId: auth.organizationId,
    membershipId: dto.membershipId,
    date: dto.date,
    startTime: dto.startTime,
    endTime: dto.endTime,
    position: dto.position,
    slot: dto.slot ?? null,
    note: dto.note?.trim() || null,
    createdByUserId: auth.userId,
  });
  if (await hasRival(String(created._id), { organizationId: auth.organizationId, ...dto })) {
    await StaffShiftModel.deleteOne({ _id: created._id });
    throw Errors.conflict('SHIFT_CONFLICT', RACE_CONFLICT);
  }
  const view = toShiftView(created.toObject() as StaffShift & { _id: string }, new Map([[member.membershipId, member.name]]), false);
  return { view, warnings };
}

/** POST /staff/shifts — planifie un service (STAFF_MANAGE). */
export async function createShift(
  auth: OrganizationAuthContext,
  dto: CreateShiftDto,
  req: NextRequest,
): Promise<{ shift: ShiftView; warnings: string[] }> {
  const { view, warnings } = await insertShift(auth, dto);
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.STAFF_SHIFT_CREATED,
    target: { type: 'StaffShift', id: view.id, label: `${view.memberName} · ${view.date} ${view.startTime}-${view.endTime}` },
    details: { position: view.position, warnings: warnings.length },
    ip: clientIp(req),
  });
  return { shift: view, warnings };
}

/** PATCH /staff/shifts/:id — modifie un service encore planifie (STAFF_MANAGE). */
export async function updateShift(
  auth: OrganizationAuthContext,
  id: string,
  dto: UpdateShiftDto,
  req: NextRequest,
): Promise<{ shift: ShiftView; warnings: string[] }> {
  const current = await StaffShiftModel.findOne({ _id: id, organizationId: auth.organizationId }).lean();
  if (!current) throw Errors.notFound('Service introuvable.');
  if (current.status !== ShiftStatus.PLANNED) throw Errors.conflict('SHIFT_CANCELLED', 'Ce service est annulé : il ne peut plus être modifié.');

  const next = {
    membershipId: dto.membershipId ?? current.membershipId,
    date: dto.date ?? current.date,
    startTime: dto.startTime ?? current.startTime,
    endTime: dto.endTime ?? current.endTime,
    position: dto.position ?? (current.position as StaffPosition),
    note: dto.note !== undefined ? dto.note.trim() || null : current.note ?? null,
  };
  const previous = {
    membershipId: current.membershipId,
    date: current.date,
    startTime: current.startTime,
    endTime: current.endTime,
    position: current.position as StaffPosition,
    note: current.note ?? null,
  };
  // Le creneau (midi/soir) ne reste vrai que si les heures n'ont pas bouge.
  const slot = next.startTime === current.startTime && next.endTime === current.endTime ? current.slot ?? null : null;
  const { member, warnings } = await validateShift(auth, next, id);
  await StaffShiftModel.updateOne(
    { _id: id, organizationId: auth.organizationId, status: ShiftStatus.PLANNED },
    { $set: { ...next, slot } },
  );
  if (await hasRival(id, { organizationId: auth.organizationId, ...next })) {
    // On annule la modification, jamais le service : supprimer ici perdrait le service d'origine.
    await StaffShiftModel.updateOne(
      { _id: id, organizationId: auth.organizationId, ...next },
      { $set: { ...previous, slot: current.slot ?? null } },
    );
    throw Errors.conflict('SHIFT_CONFLICT', RACE_CONFLICT);
  }
  const updated = await StaffShiftModel.findOne({ _id: id, organizationId: auth.organizationId }).lean();
  if (!updated) throw Errors.notFound('Service introuvable.');
  const view = toShiftView(updated as StaffShift & { _id: string }, new Map([[member.membershipId, member.name]]), false);
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.STAFF_SHIFT_UPDATED,
    target: { type: 'StaffShift', id, label: `${view.memberName} · ${view.date} ${view.startTime}-${view.endTime}` },
    details: {
      before: { membershipId: current.membershipId, date: current.date, startTime: current.startTime, endTime: current.endTime },
      after: { membershipId: next.membershipId, date: next.date, startTime: next.startTime, endTime: next.endTime },
    },
    ip: clientIp(req),
  });
  return { shift: view, warnings };
}

/** DELETE /staff/shifts/:id — annule un service (conserve dans l'historique, STAFF_MANAGE). */
export async function cancelShift(auth: OrganizationAuthContext, id: string, req: NextRequest): Promise<{ id: string; status: string }> {
  const done = await StaffShiftModel.findOneAndUpdate(
    { _id: id, organizationId: auth.organizationId, status: ShiftStatus.PLANNED },
    { $set: { status: ShiftStatus.CANCELLED } },
    { returnDocument: 'after' },
  ).lean();
  if (!done) {
    const exists = await StaffShiftModel.exists({ _id: id, organizationId: auth.organizationId });
    if (!exists) throw Errors.notFound('Service introuvable.');
    return { id, status: ShiftStatus.CANCELLED }; // deja annule : l'action est idempotente
  }
  const team = await loadTeam(auth.organizationId);
  const name = team.find((m) => m.membershipId === done.membershipId)?.name ?? 'Employé';
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.STAFF_SHIFT_CANCELLED,
    target: { type: 'StaffShift', id, label: `${name} · ${done.date} ${done.startTime}-${done.endTime}` },
    ip: clientIp(req),
  });
  return { id, status: ShiftStatus.CANCELLED };
}

/**
 * POST /staff/shifts/bulk — applique une proposition de planning (STAFF_MANAGE).
 * Chaque service passe les memes controles qu'une creation isolee ; ceux qui echouent sont
 * listes avec la raison, les autres sont enregistres (pas de tout-ou-rien).
 */
export async function bulkCreateShifts(
  auth: OrganizationAuthContext,
  dto: BulkShiftsDto,
  req: NextRequest,
): Promise<{ created: ShiftView[]; skipped: { index: number; reason: string }[]; warnings: string[] }> {
  const created: ShiftView[] = [];
  const skipped: { index: number; reason: string }[] = [];
  const warnings: string[] = [];
  for (const [index, item] of dto.shifts.entries()) {
    try {
      const r = await insertShift(auth, item);
      created.push(r.view);
      warnings.push(...r.warnings);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      skipped.push({ index, reason: error.message });
    }
  }
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.STAFF_PLANNING_APPLIED,
    target: { type: 'StaffPlanning', label: `${created.length} service(s) planifié(s)` },
    details: { created: created.length, skipped: skipped.length, firstDate: created[0]?.date ?? null },
    ip: clientIp(req),
  });
  return { created, skipped, warnings: [...new Set(warnings)] };
}
