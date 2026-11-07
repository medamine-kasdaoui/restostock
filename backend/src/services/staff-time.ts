import type { NextRequest } from 'next/server';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { AuditAction } from '../lib/audit-actions';
import { AppError, Errors } from '../lib/errors';
import { clientIp } from '../lib/request-info';
import {
  LeaveStatus,
  LeaveType,
  ShiftStatus,
  StaffPosition,
  addDays,
  dateInTz,
  hoursFr,
  leaveDaysWithin,
  minutesBetween,
  plannedMinutesByMember,
  shiftMinutes,
  toCsv,
  workedMinutesByMember,
  type ServiceSlot,
} from '../lib/staff-core';
import type { CorrectTimeEntryDto, RangeQueryDto } from '../dto/staff.dto';
import { StaffLeaveModel, StaffShiftModel, StaffTimeEntryModel, type StaffTimeEntry } from '../models/staff';
import { recordAudit } from './audit';
import { Permission } from '../lib/permissions';
import { isClockedRole, loadTeam, orgTimezone, requireMember } from './staff';
import { assertRange, visibleMembership, type ShiftView } from './staff-planning';
import { isDuplicateKey } from './transaction';

export interface EntryView {
  id: string;
  membershipId: string;
  memberName: string;
  date: string;
  clockInAt: Date;
  clockOutAt: Date | null;
  open: boolean;
  /** Duree en minutes ; pour une session ouverte, depuis l'arrivee jusqu'a maintenant. */
  minutes: number;
  correctionNote: string | null;
}

function toEntryView(e: StaffTimeEntry & { _id: string }, names: Map<string, string>, now = new Date()): EntryView {
  return {
    id: String(e._id),
    membershipId: e.membershipId,
    memberName: names.get(e.membershipId) ?? 'Employé retiré',
    date: e.date,
    clockInAt: e.clockInAt,
    clockOutAt: e.clockOutAt ?? null,
    open: e.open,
    minutes: minutesBetween(e.clockInAt, e.clockOutAt ?? now),
    correctionNote: e.correctionNote ?? null,
  };
}

/** Le pointage concerne la personne connectee : un compte sans affectation n'en a pas. */
function ownMembership(auth: OrganizationAuthContext): string {
  if (!auth.membershipId) throw Errors.forbidden();
  return auth.membershipId;
}

/** GET /staff/me — ma journee : session en cours, mes services du jour, mes derniers pointages (STAFF_SELF). */
export async function getMyDay(auth: OrganizationAuthContext): Promise<{
  timezone: string;
  today: string;
  membershipId: string;
  /** Faux pour le patron : il dirige, il ne pointe pas. */
  canClockIn: boolean;
  openEntry: EntryView | null;
  todayShifts: ShiftView[];
  recent: EntryView[];
}> {
  const membershipId = ownMembership(auth);
  const timezone = await orgTimezone(auth.organizationId);
  const now = new Date();
  const today = dateInTz(now, timezone);
  const [open, shifts, recent, team] = await Promise.all([
    StaffTimeEntryModel.findOne({ organizationId: auth.organizationId, membershipId, open: true }).lean(),
    StaffShiftModel.find({ organizationId: auth.organizationId, membershipId, date: today, status: ShiftStatus.PLANNED }).sort({ startTime: 1 }).lean(),
    StaffTimeEntryModel.find({ organizationId: auth.organizationId, membershipId }).sort({ clockInAt: -1 }).limit(10).lean(),
    loadTeam(auth.organizationId),
  ]);
  const names = new Map(team.map((m) => [m.membershipId, m.name]));
  return {
    timezone,
    today,
    membershipId,
    canClockIn: !auth.permissions.includes(Permission.STAFF_MANAGE),
    openEntry: open ? toEntryView(open as StaffTimeEntry & { _id: string }, names, now) : null,
    todayShifts: shifts.map((s) => ({
      id: String(s._id),
      membershipId: s.membershipId,
      memberName: names.get(s.membershipId) ?? '',
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      minutes: shiftMinutes(s.startTime, s.endTime),
      position: s.position as StaffPosition,
      slot: (s.slot as ServiceSlot | null) ?? null,
      status: s.status,
      note: s.note ?? null,
      onLeave: false,
    })),
    recent: recent.map((e) => toEntryView(e as StaffTimeEntry & { _id: string }, names, now)),
  };
}

/** POST /staff/time/clock-in — j'arrive (STAFF_SELF). Une seule session ouverte a la fois. */
export async function clockIn(auth: OrganizationAuthContext): Promise<EntryView> {
  const membershipId = ownMembership(auth);
  if (auth.permissions.includes(Permission.STAFF_MANAGE)) {
    throw Errors.forbidden('Le patron ne pointe pas : le pointage concerne le personnel.');
  }
  // Garantit que l'index unique "une seule session ouverte" existe avant la premiere ecriture.
  await StaffTimeEntryModel.init();
  const timezone = await orgTimezone(auth.organizationId);
  const now = new Date();
  try {
    const created = await StaffTimeEntryModel.create({
      organizationId: auth.organizationId,
      membershipId,
      date: dateInTz(now, timezone),
      clockInAt: now,
      open: true,
    });
    return toEntryView(created.toObject() as StaffTimeEntry & { _id: string }, new Map([[membershipId, `${auth.firstName} ${auth.lastName}`]]), now);
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw Errors.conflict('ALREADY_CLOCKED_IN', 'Vous avez déjà une session de pointage en cours. Pointez votre départ avant de recommencer.');
    }
    throw error;
  }
}

/** POST /staff/time/clock-out — je pars (STAFF_SELF). */
export async function clockOut(auth: OrganizationAuthContext): Promise<EntryView> {
  const membershipId = ownMembership(auth);
  const now = new Date();
  const done = await StaffTimeEntryModel.findOneAndUpdate(
    { organizationId: auth.organizationId, membershipId, open: true },
    { $set: { clockOutAt: now, open: false } },
    { returnDocument: 'after' },
  ).lean();
  if (!done) throw Errors.conflict('NOT_CLOCKED_IN', "Aucune session de pointage en cours : pointez d'abord votre arrivée.");
  return toEntryView(done as StaffTimeEntry & { _id: string }, new Map([[membershipId, `${auth.firstName} ${auth.lastName}`]]), now);
}

/** GET /staff/time?from&to — pointages d'une periode (STAFF_SELF : les siens ; STAFF_READ : toute l'equipe). */
export async function listEntries(auth: OrganizationAuthContext, query: RangeQueryDto): Promise<EntryView[]> {
  assertRange(query.from, query.to);
  const membershipId = visibleMembership(auth, query.membershipId);
  const filter: Record<string, unknown> = { organizationId: auth.organizationId, date: { $gte: query.from, $lte: query.to } };
  if (membershipId) filter.membershipId = membershipId;
  const [entries, team] = await Promise.all([
    StaffTimeEntryModel.find(filter).sort({ clockInAt: -1 }).limit(1000).lean(),
    loadTeam(auth.organizationId),
  ]);
  const names = new Map(team.map((m) => [m.membershipId, m.name]));
  const now = new Date();
  return entries.map((e) => toEntryView(e as StaffTimeEntry & { _id: string }, names, now));
}

/** PATCH /staff/time/:id — le patron corrige un pointage ; la raison est obligatoire et tracee (STAFF_MANAGE). */
export async function correctEntry(
  auth: OrganizationAuthContext,
  id: string,
  dto: CorrectTimeEntryDto,
  req: NextRequest,
): Promise<EntryView> {
  const entry = await StaffTimeEntryModel.findOne({ _id: id, organizationId: auth.organizationId }).lean();
  if (!entry) throw Errors.notFound('Pointage introuvable.');

  const now = new Date();
  const clockInAt = new Date(dto.clockInAt);
  const clockOutAt = dto.clockOutAt ? new Date(dto.clockOutAt) : null;
  const fields: Record<string, string> = {};
  if ((dto.note ?? '').trim().length < 3) fields.note = 'Indiquez la raison de la correction (3 caractères minimum).';
  if (Number.isNaN(clockInAt.getTime())) fields.clockInAt = 'Heure invalide.';
  if (clockOutAt && Number.isNaN(clockOutAt.getTime())) fields.clockOutAt = 'Heure invalide.';
  if (!fields.clockInAt && clockInAt.getTime() > now.getTime() + 5 * 60_000) fields.clockInAt = "L'arrivée ne peut pas être dans le futur.";
  if (clockOutAt && !fields.clockOutAt) {
    if (clockOutAt.getTime() <= clockInAt.getTime()) fields.clockOutAt = "Le départ doit être après l'arrivée.";
    else if (clockOutAt.getTime() - clockInAt.getTime() > 24 * 3_600_000) fields.clockOutAt = 'Une session ne peut pas dépasser 24 heures.';
    else if (clockOutAt.getTime() > now.getTime() + 5 * 60_000) fields.clockOutAt = 'Le départ ne peut pas être dans le futur.';
  }
  if (Object.keys(fields).length) throw new AppError(400, 'VALIDATION_ERROR', 'Certains champs sont invalides.', fields);

  // Une session ouverte court jusqu'a maintenant : on la compare comme telle.
  const overlapping = await StaffTimeEntryModel.findOne({
    organizationId: auth.organizationId,
    membershipId: entry.membershipId,
    _id: { $ne: id },
    clockInAt: { $lt: clockOutAt ?? now },
    $or: [{ clockOutAt: null }, { clockOutAt: { $gt: clockInAt } }],
  }).lean();
  if (overlapping) {
    throw Errors.conflict('ENTRY_OVERLAP', 'Cette correction chevauche une autre session de pointage de la même personne.');
  }

  const timezone = await orgTimezone(auth.organizationId);
  try {
    await StaffTimeEntryModel.updateOne(
      { _id: id, organizationId: auth.organizationId },
      {
        $set: {
          clockInAt,
          clockOutAt,
          open: clockOutAt === null,
          date: dateInTz(clockInAt, timezone),
          correctionNote: dto.note.trim(),
          correctedByUserId: auth.userId,
        },
      },
    );
  } catch (error) {
    if (isDuplicateKey(error)) throw Errors.conflict('ALREADY_CLOCKED_IN', 'Cette personne a déjà une autre session ouverte.');
    throw error;
  }
  const member = await requireMember(auth.organizationId, entry.membershipId);
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.STAFF_TIME_CORRECTED,
    target: { type: 'StaffTimeEntry', id, label: `${member.name} · ${entry.date}` },
    details: {
      before: { clockInAt: entry.clockInAt, clockOutAt: entry.clockOutAt ?? null },
      after: { clockInAt, clockOutAt },
      reason: dto.note.trim(),
    },
    ip: clientIp(req),
  });
  const updated = await StaffTimeEntryModel.findOne({ _id: id, organizationId: auth.organizationId }).lean();
  return toEntryView(updated as StaffTimeEntry & { _id: string }, new Map([[member.membershipId, member.name]]), now);
}

/**
 * GET /staff/time/export?month=AAAA-MM — heures du mois par employe, en CSV pour la paie (STAFF_MANAGE).
 * Une ligne par personne qui pointe (le patron ne pointe pas) : planifie, pointe, ecart et jours d'absence.
 */
export async function exportMonthHours(auth: OrganizationAuthContext, month: string, req: NextRequest): Promise<string> {
  const from = `${month}-01`;
  const to = addDays(addDays(from, 31).slice(0, 8) + '01', -1);
  const filter = { organizationId: auth.organizationId, date: { $gte: from, $lte: to } };
  const [team, shifts, entries, leaves] = await Promise.all([
    loadTeam(auth.organizationId),
    StaffShiftModel.find({ ...filter, status: ShiftStatus.PLANNED }).lean(),
    StaffTimeEntryModel.find(filter).lean(),
    StaffLeaveModel.find({ organizationId: auth.organizationId, status: LeaveStatus.APPROVED, startDate: { $lte: to }, endDate: { $gte: from } }).lean(),
  ]);
  const planned = plannedMinutesByMember(shifts);
  const worked = workedMinutesByMember(entries.map((e) => ({ ...e, clockOutAt: e.clockOutAt ?? null })), new Date());
  const leaveDays = (membershipId: string, type: string) =>
    leaves.filter((l) => l.membershipId === membershipId && l.type === type).reduce((n, l) => n + leaveDaysWithin(l, from, to), 0);

  const rows: (string | number)[][] = [[
    'Employé', 'Rôle', 'Contrat (h/sem.)', 'Heures planifiées', 'Heures pointées', 'Écart (h)',
    'Jours travaillés', 'Congés payés (j)', 'Maladie (j)', 'Autres absences (j)', 'Pointages corrigés',
  ]];
  for (const m of team.filter((t) => isClockedRole(t.role))) {
    const mine = entries.filter((e) => e.membershipId === m.membershipId);
    const p = planned.get(m.membershipId) ?? 0;
    const w = worked.get(m.membershipId) ?? 0;
    rows.push([
      m.name, m.roleLabel, m.weeklyHours, hoursFr(p), hoursFr(w), hoursFr(w - p),
      new Set(mine.map((e) => e.date)).size,
      leaveDays(m.membershipId, LeaveType.CONGE_PAYE),
      leaveDays(m.membershipId, LeaveType.MALADIE),
      leaveDays(m.membershipId, LeaveType.SANS_SOLDE) + leaveDays(m.membershipId, LeaveType.AUTRE),
      mine.filter((e) => e.correctionNote).length,
    ]);
  }
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.STAFF_HOURS_EXPORTED,
    target: { type: 'StaffHours', id: month, label: `Heures ${month}` },
    details: { month, rows: rows.length - 1 },
    ip: clientIp(req),
  });
  // BOM : Excel ouvre le fichier en UTF-8 (accents corrects).
  return '﻿' + toCsv(rows);
}
