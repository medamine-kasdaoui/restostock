import type { OrganizationAuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import { NvidiaNimError, askNvidiaNim } from '../lib/nvidia-nim';
import {
  AnomalyType,
  LeaveStatus,
  ServiceSlot,
  ShiftStatus,
  STAFF_RULES,
  addDays,
  dateInTz,
  computeLeaveImpact,
  detectAnomalies,
  eachDate,
  minutesBetween,
  plannedMinutesByMember,
  shiftEndDate,
  shiftMinutes,
  suggestPlanning,
  weekStart,
  workedMinutesByMember,
  zonedToUtc,
  type Anomaly,
  type LeaveImpact,
  type ProposedShift,
  type StaffPosition,
  type UnfilledNeed,
} from '../lib/staff-core';
import type { RangeQueryDto, SuggestPlanningDto } from '../dto/staff.dto';
import { MembershipStatus } from '../models/membership';
import { StaffLeaveModel, StaffShiftModel, StaffTimeEntryModel } from '../models/staff';
import { isClockedRole, loadTeam, orgTimezone } from './staff';
import { assertRange } from './staff-planning';

export interface DashboardView {
  date: string;
  timezone: string;
  headcount: number;
  onDuty: { membershipId: string; name: string; since: Date }[];
  expectedToday: { membershipId: string; name: string; startTime: string; endTime: string; position: string; arrived: boolean }[];
  absentToday: { membershipId: string; name: string; leaveType: string }[];
  late: { membershipId: string; name: string; minutes: number; startTime: string }[];
  pendingLeaves: number;
  hoursThisWeek: { membershipId: string; name: string; plannedMinutes: number; workedMinutes: number; contractMinutes: number }[];
  /** Part des services termines (30 derniers jours) ou la personne s'est presentee ; null s'il n'y en a aucun. */
  presenceRate30d: number | null;
  anomalies7d: Record<string, number>;
}

/** GET /staff/dashboard — vue du jour pour le patron et le chef (STAFF_READ). */
export async function getDashboard(auth: OrganizationAuthContext): Promise<DashboardView> {
  const orgId = auth.organizationId;
  const timeZone = await orgTimezone(orgId);
  const now = new Date();
  const today = dateInTz(now, timeZone);
  const monday = weekStart(today);
  const since30 = addDays(today, -30);

  const [team, allShifts30, allEntries30, allLeaves, allOpenEntries, pending] = await Promise.all([
    loadTeam(orgId),
    StaffShiftModel.find({ organizationId: orgId, date: { $gte: since30, $lte: addDays(monday, 6) }, status: ShiftStatus.PLANNED }).lean(),
    StaffTimeEntryModel.find({ organizationId: orgId, date: { $gte: addDays(since30, -1), $lte: today } }).lean(),
    StaffLeaveModel.find({ organizationId: orgId, status: LeaveStatus.APPROVED, endDate: { $gte: since30 } }).lean(),
    StaffTimeEntryModel.find({ organizationId: orgId, open: true }).lean(),
    StaffLeaveModel.countDocuments({ organizationId: orgId, status: LeaveStatus.PENDING }),
  ]);
  const only = <T extends { membershipId: string }>(rows: T[], ids: Set<string>) => rows.filter((r) => ids.has(r.membershipId));
  // Le patron ne pointe pas : il n'entre ni dans les presences, ni dans les retards, ni dans les anomalies.
  const tracked = new Set(team.filter((m) => isClockedRole(m.role)).map((m) => m.membershipId));
  const active = team.filter((m) => m.status === MembershipStatus.ACTIVE && tracked.has(m.membershipId));
  const shifts30 = only(allShifts30, tracked);
  const entries30 = only(allEntries30, tracked);
  const leaves = only(allLeaves, tracked);
  const openEntries = only(allOpenEntries, tracked);
  const names = new Map(team.map((m) => [m.membershipId, m.name]));
  const nameOf = (id: string) => names.get(id) ?? 'Employé retiré';

  const todays = shifts30.filter((s) => s.date === today).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const openIds = new Set(openEntries.map((e) => e.membershipId));
  const arrivedToday = new Set(entries30.filter((e) => e.date === today).map((e) => e.membershipId));

  const absentToday = leaves
    .filter((l) => l.startDate <= today && today <= l.endDate)
    .map((l) => ({ membershipId: l.membershipId, name: nameOf(l.membershipId), leaveType: l.type }));

  const late = todays
    .filter((s) => {
      const start = zonedToUtc(s.date, s.startTime, timeZone);
      const end = zonedToUtc(shiftEndDate(s), s.endTime, timeZone);
      const waited = minutesBetween(start, now);
      return waited > STAFF_RULES.toleranceMinutes && now < end && !arrivedToday.has(s.membershipId) && !openIds.has(s.membershipId)
        && !absentToday.some((a) => a.membershipId === s.membershipId);
    })
    .map((s) => ({
      membershipId: s.membershipId,
      name: nameOf(s.membershipId),
      minutes: minutesBetween(zonedToUtc(s.date, s.startTime, timeZone), now),
      startTime: s.startTime,
    }));

  const weekShifts = shifts30.filter((s) => s.date >= monday && s.date <= addDays(monday, 6));
  const planned = plannedMinutesByMember(weekShifts as never[]);
  const worked = workedMinutesByMember(
    entries30.filter((e) => e.date >= monday && e.date <= addDays(monday, 6)) as never[],
    now,
  );

  const anomalies = detectAnomalies({
    shifts: shifts30.filter((s) => s.date <= today) as never[],
    entries: entries30 as never[],
    leaves: leaves as never[],
    timeZone,
    now,
  });
  const ended30 = shifts30.filter((s) => s.date <= today && zonedToUtc(shiftEndDate(s), s.endTime, timeZone) < now).length;
  const noShows30 = anomalies.filter((a) => a.type === AnomalyType.NO_SHOW).length;
  const weekAgo = addDays(today, -6);
  const anomalies7d: Record<string, number> = {};
  for (const a of anomalies.filter((x) => x.date >= weekAgo)) anomalies7d[a.type] = (anomalies7d[a.type] ?? 0) + 1;

  return {
    date: today,
    timezone: timeZone,
    headcount: active.length,
    onDuty: openEntries.map((e) => ({ membershipId: e.membershipId, name: nameOf(e.membershipId), since: e.clockInAt })),
    expectedToday: todays.map((s) => ({
      membershipId: s.membershipId,
      name: nameOf(s.membershipId),
      startTime: s.startTime,
      endTime: s.endTime,
      position: s.position,
      arrived: arrivedToday.has(s.membershipId) || openIds.has(s.membershipId),
    })),
    absentToday,
    late,
    pendingLeaves: pending,
    hoursThisWeek: active.map((m) => ({
      membershipId: m.membershipId,
      name: m.name,
      plannedMinutes: planned.get(m.membershipId) ?? 0,
      workedMinutes: worked.get(m.membershipId) ?? 0,
      contractMinutes: m.weeklyHours * 60,
    })),
    presenceRate30d: ended30 === 0 ? null : Math.round(((ended30 - noShows30) / ended30) * 1000) / 10,
    anomalies7d,
  };
}

export interface AnomalyView extends Anomaly {
  memberName: string;
}

export interface AnomaliesResult {
  from: string;
  to: string;
  items: AnomalyView[];
  counts: Record<string, number>;
  /** Texte de synthese ; `mode` indique s'il vient du modele d'IA ou d'un simple calcul. */
  summary: { text: string; mode: 'ia' | 'regles' };
}

const ANOMALY_LABEL: Record<string, string> = {
  LATE: 'retard(s)',
  EARLY_LEAVE: 'départ(s) anticipé(s)',
  NO_SHOW: 'absence(s) non justifiée(s)',
  MISSING_CLOCK_OUT: 'oubli(s) de pointage de départ',
  LONG_DAY: 'journée(s) trop longue(s)',
};

function ruleSummary(counts: Record<string, number>, from: string, to: string, people: number): string {
  const parts = Object.entries(counts).map(([type, n]) => `${n} ${ANOMALY_LABEL[type] ?? type}`);
  if (parts.length === 0) return `Aucune anomalie de pointage du ${from} au ${to}.`;
  return `Du ${from} au ${to} : ${parts.join(', ')} (${people} personne${people > 1 ? 's' : ''} concernée${people > 1 ? 's' : ''}).`;
}

/**
 * GET /staff/anomalies — anomalies de pointage d'une periode (STAFF_MANAGE).
 * La detection est faite par des REGLES (deterministes, expliquables). Le modele d'IA, s'il est
 * configure, ne fait que reformuler la synthese : il ne recoit que des compteurs, JAMAIS de noms.
 */
export async function getAnomalies(auth: OrganizationAuthContext, query: RangeQueryDto): Promise<AnomaliesResult> {
  assertRange(query.from, query.to);
  const orgId = auth.organizationId;
  const timeZone = await orgTimezone(orgId);
  const now = new Date();
  const [team, allShifts, allEntries, leaves] = await Promise.all([
    loadTeam(orgId),
    StaffShiftModel.find({ organizationId: orgId, date: { $gte: query.from, $lte: query.to }, status: ShiftStatus.PLANNED }).lean(),
    StaffTimeEntryModel.find({ organizationId: orgId, date: { $gte: addDays(query.from, -1), $lte: query.to } }).lean(),
    StaffLeaveModel.find({ organizationId: orgId, status: LeaveStatus.APPROVED, endDate: { $gte: query.from }, startDate: { $lte: query.to } }).lean(),
  ]);
  const trackedIds = new Set(team.filter((m) => isClockedRole(m.role)).map((m) => m.membershipId));
  const shifts = allShifts.filter((s) => trackedIds.has(s.membershipId));
  const entries = allEntries.filter((e) => trackedIds.has(e.membershipId));
  const names = new Map(team.map((m) => [m.membershipId, m.name]));
  const found = detectAnomalies({ shifts: shifts as never[], entries: entries as never[], leaves: leaves as never[], timeZone, now })
    .filter((a) => a.date >= query.from && a.date <= query.to);

  const counts: Record<string, number> = {};
  for (const a of found) counts[a.type] = (counts[a.type] ?? 0) + 1;
  const people = new Set(found.map((a) => a.membershipId)).size;
  const base = ruleSummary(counts, query.from, query.to, people);

  let summary: AnomaliesResult['summary'] = { text: base, mode: 'regles' };
  if (found.length > 0) {
    try {
      const text = await askNvidiaNim([
        {
          role: 'system',
          content:
            "Tu es l'assistant RH d'un restaurant. Reformule en 2 ou 3 phrases courtes, en français, un constat chiffré. N'invente aucun chiffre, ne cite aucun nom, ne porte aucun jugement sur les personnes.",
        },
        { role: 'user', content: `Constat à reformuler : ${base}` },
      ]);
      summary = { text: text.slice(0, 600), mode: 'ia' };
    } catch (error) {
      // IA non configuree ou indisponible : la synthese par regles reste affichee.
      if (!(error instanceof NvidiaNimError)) throw error;
    }
  }
  return {
    from: query.from,
    to: query.to,
    items: found.map((a) => ({ ...a, memberName: names.get(a.membershipId) ?? 'Employé retiré' })),
    counts,
    summary,
  };
}

export interface SuggestionResult {
  weekStart: string;
  proposals: (ProposedShift & { memberName: string })[];
  unfilled: UnfilledNeed[];
  perMember: { membershipId: string; name: string; addedMinutes: number; totalMinutes: number; contractMinutes: number }[];
  /** Calcul par regles (equilibrage des heures) : rien n'est enregistre tant que le patron n'applique pas. */
  mode: 'regles';
}

/** POST /staff/assistant/suggest — propose un planning de semaine, sans rien enregistrer (STAFF_MANAGE). */
export async function suggestWeek(auth: OrganizationAuthContext, dto: SuggestPlanningDto): Promise<SuggestionResult> {
  const orgId = auth.organizationId;
  if (weekStart(dto.weekStart) !== dto.weekStart || !/^\d{4}-\d{2}-\d{2}$/.test(dto.weekStart)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'La semaine doit commencer un lundi.', { weekStart: 'Choisissez un lundi.' });
  }
  const dates = eachDate(dto.weekStart, addDays(dto.weekStart, 6));
  const [team, shifts, leaves] = await Promise.all([
    loadTeam(orgId),
    StaffShiftModel.find({ organizationId: orgId, date: { $in: dates }, status: ShiftStatus.PLANNED }).lean(),
    StaffLeaveModel.find({ organizationId: orgId, status: LeaveStatus.APPROVED, endDate: { $gte: dates[0] }, startDate: { $lte: dates[6] } }).lean(),
  ]);
  // Le patron n'est pas propose par l'assistant : on planifie le personnel.
  const active = team.filter((m) => m.status === MembershipStatus.ACTIVE && isClockedRole(m.role));
  const result = suggestPlanning({
    dates,
    needs: dto.needs.map((n) => ({ position: n.position as StaffPosition, slot: n.slot as ServiceSlot, count: n.count })),
    staff: active.map((m) => ({ membershipId: m.membershipId, position: m.position, weeklyHours: m.weeklyHours })),
    existingShifts: shifts as never[],
    leaves: leaves as never[],
  });

  const names = new Map(team.map((m) => [m.membershipId, m.name]));
  const existing = plannedMinutesByMember(shifts as never[]);
  const added = new Map<string, number>();
  for (const p of result.proposals) added.set(p.membershipId, (added.get(p.membershipId) ?? 0) + shiftMinutes(p.startTime, p.endTime));
  return {
    weekStart: dto.weekStart,
    proposals: result.proposals.map((p) => ({ ...p, memberName: names.get(p.membershipId) ?? '' })),
    unfilled: result.unfilled,
    perMember: active
      .filter((m) => added.has(m.membershipId) || existing.has(m.membershipId))
      .map((m) => ({
        membershipId: m.membershipId,
        name: m.name,
        addedMinutes: added.get(m.membershipId) ?? 0,
        totalMinutes: (added.get(m.membershipId) ?? 0) + (existing.get(m.membershipId) ?? 0),
        contractMinutes: m.weeklyHours * 60,
      })),
    mode: 'regles',
  };
}

export interface LeaveImpactView extends Omit<LeaveImpact, 'sameRoleOff' | 'pendingOverlaps'> {
  leaveId: string;
  memberName: string;
  position: string;
  startDate: string;
  endDate: string;
  days: number;
  sameRoleOff: { name: string; startDate: string; endDate: string }[];
  pendingOverlaps: { name: string; startDate: string; endDate: string; samePosition: boolean }[];
  /** Phrase d'aide a la decision. `mode` dit si elle vient du modele d'IA ou d'un simple calcul. */
  summary: { text: string; mode: 'ia' | 'regles' };
}

function impactText(i: LeaveImpact, name: string, days: number): string {
  const parts: string[] = [];
  if (i.shifts.length === 0) parts.push(`${name} n'a aucun service planifié pendant ces ${days} jour(s).`);
  else {
    parts.push(`${i.shifts.length} service(s) planifié(s) de ${name} seraient à réaffecter.`);
    if (i.uncoveredCount > 0) parts.push(`${i.uncoveredCount} d'entre eux n'ont aucun collègue du même poste : l'équipe serait à découvert.`);
  }
  if (i.sameRoleOff.length > 0) parts.push(`${i.sameRoleOff.length} collègue(s) du même poste sont déjà en congé sur la période.`);
  const samePos = i.pendingOverlaps.filter((p) => p.samePosition).length;
  if (samePos > 0) parts.push(`${samePos} autre(s) demande(s) du même poste attendent aussi une décision sur ces dates.`);
  if (i.headcount > 1 && i.peakAbsent * 2 > i.headcount) parts.push(`Jusqu'à ${i.peakAbsent} personne(s) sur ${i.headcount} seraient absentes le même jour.`);
  return parts.join(' ');
}

/**
 * GET /staff/leaves/:id/impact — ce qui changerait si la demande etait validee (STAFF_MANAGE).
 * Ne modifie RIEN. Le calcul est fait par des regles ; le modele d'IA, s'il est configure, ne fait
 * que reformuler la synthese a partir de COMPTEURS (jamais de noms) et ne decide de rien.
 */
export async function getLeaveImpact(auth: OrganizationAuthContext, id: string): Promise<LeaveImpactView> {
  const orgId = auth.organizationId;
  const leave = await StaffLeaveModel.findOne({ _id: id, organizationId: orgId }).lean();
  if (!leave) throw Errors.notFound('Demande de congé introuvable.');
  const team = await loadTeam(orgId);
  const requester = team.find((m) => m.membershipId === leave.membershipId);
  if (!requester) throw Errors.notFound('Employé introuvable.');

  const [shifts, others] = await Promise.all([
    StaffShiftModel.find({ organizationId: orgId, date: { $gte: leave.startDate, $lte: leave.endDate }, status: ShiftStatus.PLANNED }).lean(),
    StaffLeaveModel.find({
      organizationId: orgId,
      _id: { $ne: id },
      status: { $in: [LeaveStatus.APPROVED, LeaveStatus.PENDING] },
      startDate: { $lte: leave.endDate },
      endDate: { $gte: leave.startDate },
    }).lean(),
  ]);
  const members = team.filter((m) => m.status === MembershipStatus.ACTIVE && isClockedRole(m.role));
  const impact = computeLeaveImpact({
    leave: { membershipId: leave.membershipId, startDate: leave.startDate, endDate: leave.endDate },
    requesterPosition: requester.position,
    shifts: shifts as never[],
    leaves: others as never[],
    members: members.map((m) => ({ membershipId: m.membershipId, position: m.position })),
  });

  const nameOf = (mid: string) => team.find((m) => m.membershipId === mid)?.name ?? 'Employé retiré';
  const base = impactText(impact, requester.name, leave.days);
  let summary: LeaveImpactView['summary'] = { text: base, mode: 'regles' };
  if (impact.level !== 'OK') {
    try {
      const text = await askNvidiaNim([
        {
          role: 'system',
          content:
            "Tu aides le patron d'un restaurant à décider d'une demande de congé. Reformule en 2 ou 3 phrases courtes, en français, le constat chiffré fourni. N'invente aucun chiffre, ne cite aucun nom, ne décide pas à la place du patron et ne juge pas la personne.",
        },
        {
          role: 'user',
          content: `Constat : ${impactText(impact, 'la personne', leave.days).replace(requester.name, 'la personne')} Niveau de vigilance : ${impact.level}.`,
        },
      ]);
      summary = { text: text.slice(0, 600), mode: 'ia' };
    } catch (error) {
      if (!(error instanceof NvidiaNimError)) throw error; // IA absente ou en panne : le texte par regles reste affiche.
    }
  }

  return {
    leaveId: id,
    memberName: requester.name,
    position: requester.position,
    startDate: leave.startDate,
    endDate: leave.endDate,
    days: leave.days,
    level: impact.level,
    shifts: impact.shifts,
    uncoveredCount: impact.uncoveredCount,
    sameRoleOff: impact.sameRoleOff.map((l) => ({ name: nameOf(l.membershipId), startDate: l.startDate, endDate: l.endDate })),
    pendingOverlaps: impact.pendingOverlaps.map((l) => ({ name: nameOf(l.membershipId), startDate: l.startDate, endDate: l.endDate, samePosition: l.samePosition })),
    peakAbsent: impact.peakAbsent,
    headcount: impact.headcount,
    summary,
  };
}
