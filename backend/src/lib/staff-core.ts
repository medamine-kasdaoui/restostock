/**
 * Regles pures de la gestion du personnel (planning, pointage, conges, anomalies,
 * proposition de planning). AUCUN import : ce fichier se teste sans base de donnees
 * (voir tests/staff-core.test.mjs) et les services ne font que l'appeler.
 *
 * Conventions :
 * - une date est une chaine "AAAA-MM-JJ" et une heure "HH:MM", exprimees dans le fuseau
 *   du restaurant (reglage `timezone`) ;
 * - un pointage est un INSTANT reel (Date), converti avec ce meme fuseau pour comparer.
 */

export const StaffPosition = {
  DIRECTION: 'DIRECTION',
  CUISINE: 'CUISINE',
  SALLE: 'SALLE',
  CAISSE: 'CAISSE',
  LIVRAISON: 'LIVRAISON',
} as const;
export type StaffPosition = (typeof StaffPosition)[keyof typeof StaffPosition];

export const ContractType = {
  CDI: 'CDI',
  CDD: 'CDD',
  SAISONNIER: 'SAISONNIER',
  STAGE: 'STAGE',
  EXTRA: 'EXTRA',
} as const;
export type ContractType = (typeof ContractType)[keyof typeof ContractType];

export const ShiftStatus = { PLANNED: 'PLANNED', CANCELLED: 'CANCELLED' } as const;
export type ShiftStatus = (typeof ShiftStatus)[keyof typeof ShiftStatus];

export const LeaveType = {
  CONGE_PAYE: 'CONGE_PAYE',
  MALADIE: 'MALADIE',
  SANS_SOLDE: 'SANS_SOLDE',
  AUTRE: 'AUTRE',
} as const;
export type LeaveType = (typeof LeaveType)[keyof typeof LeaveType];

export const LeaveStatus = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
} as const;
export type LeaveStatus = (typeof LeaveStatus)[keyof typeof LeaveStatus];

export const ServiceSlot = { MIDI: 'MIDI', SOIR: 'SOIR' } as const;
export type ServiceSlot = (typeof ServiceSlot)[keyof typeof ServiceSlot];

/** Horaires types des deux services ; le patron peut les modifier a la creation d'un service. */
export const SLOT_TIMES: Record<ServiceSlot, { start: string; end: string }> = {
  MIDI: { start: '11:00', end: '15:00' },
  SOIR: { start: '18:00', end: '23:00' },
};

/** Reglages par defaut de l'assistant (modifiables plus tard dans les parametres si besoin). */
export const STAFF_RULES = {
  /** Retard ou depart anticipe tolere avant d'etre signale (minutes). */
  toleranceMinutes: 10,
  /** Duree de travail journaliere au-dela de laquelle on alerte (minutes). */
  maxDayMinutes: 10 * 60,
  /** Une session de pointage ouverte depuis plus longtemps est consideree comme un oubli. */
  maxOpenMinutes: 16 * 60,
  /** Un employe ne travaille pas plus de ce nombre de jours par semaine dans les propositions. */
  maxDaysPerWeek: 6,
  /** On accepte un pointage d'arrivee jusqu'a 2 h avant le debut du service. */
  earlyClockInMinutes: 120,
  defaultWeeklyHours: 40,
  /** Jours de conge paye par an quand la fiche ne precise rien (2 jours par mois). */
  defaultAnnualLeaveDays: 24,
  /** Rappel de pointage : envoye entre 10 min et 1 h apres le debut du service. */
  reminderAfterMinutes: 10,
  reminderWindowMinutes: 60,
} as const;

// ---------------------------------------------------------------------------
// Dates et heures
// ---------------------------------------------------------------------------

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Vrai pour une vraie date du calendrier ("2026-02-30" est refusee). */
export function isDateStr(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function isTimeStr(value: unknown): value is string {
  return typeof value === 'string' && TIME_RE.test(value);
}

function dateToUtcMs(date: string): number {
  const m = DATE_RE.exec(date)!;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function msToDateStr(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return msToDateStr(dateToUtcMs(date) + days * 86_400_000);
}

/** Lundi de la semaine qui contient `date`. */
export function weekStart(date: string): string {
  const dow = new Date(dateToUtcMs(date)).getUTCDay(); // 0 = dimanche
  return addDays(date, -((dow + 6) % 7));
}

/** Toutes les dates de `from` a `to` inclus (limite de securite : 400 jours). */
export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from, i = 0; d <= to && i < 400; d = addDays(d, 1), i++) out.push(d);
  return out;
}

/** Nombre de jours calendaires de `from` a `to` inclus. */
export function daysInclusive(from: string, to: string): number {
  return Math.round((dateToUtcMs(to) - dateToUtcMs(from)) / 86_400_000) + 1;
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** Duree d'un service en minutes. Une fin avant le debut = service de nuit (fin le lendemain). */
export function shiftMinutes(start: string, end: string): number {
  const diff = timeToMinutes(end) - timeToMinutes(start);
  return diff < 0 ? diff + 24 * 60 : diff;
}

/** Date a laquelle le service se termine (le lendemain pour un service de nuit). */
export function shiftEndDate(shift: { date: string; startTime: string; endTime: string }): string {
  return timeToMinutes(shift.endTime) < timeToMinutes(shift.startTime) ? addDays(shift.date, 1) : shift.date;
}

/** Debut et fin du service en minutes absolues : compare des services de jours differents. */
function absoluteRange(shift: { date: string; startTime: string; endTime: string }): [number, number] {
  const start = dateToUtcMs(shift.date) / 60_000 + timeToMinutes(shift.startTime);
  return [start, start + shiftMinutes(shift.startTime, shift.endTime)];
}

export function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return timeToMinutes(aStart) < timeToMinutes(bEnd) && timeToMinutes(bStart) < timeToMinutes(aEnd);
}

export function rangesOverlap(aFrom: string, aTo: string, bFrom: string, bTo: string): boolean {
  return aFrom <= bTo && bFrom <= aTo;
}

/** Decalage (minutes) du fuseau `timeZone` par rapport a UTC a l'instant donne. */
export function tzOffsetMinutes(instantMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - Math.floor(instantMs / 1000) * 1000) / 60_000);
}

/** Convertit date + heure "murales" du restaurant en instant reel. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const [h, m] = time.split(':').map(Number);
  const naive = dateToUtcMs(date) + (h * 60 + m) * 60_000;
  let utc = naive - tzOffsetMinutes(naive, timeZone) * 60_000;
  // Deuxieme passage : corrige le cas ou le decalage change entre les deux instants (heure d'ete).
  utc = naive - tzOffsetMinutes(utc, timeZone) * 60_000;
  return new Date(utc);
}

/** Date du jour ("AAAA-MM-JJ") dans le fuseau du restaurant. */
export function dateInTz(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

export function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 60_000));
}

// ---------------------------------------------------------------------------
// Types d'entree (formes minimales : un document Mongoose convient)
// ---------------------------------------------------------------------------

export interface ShiftLike {
  _id?: string;
  id?: string;
  membershipId: string;
  date: string;
  startTime: string;
  endTime: string;
  position?: string;
  status: string;
}

export interface EntryLike {
  _id?: string;
  id?: string;
  membershipId: string;
  date: string;
  clockInAt: Date;
  clockOutAt: Date | null;
}

export interface LeaveLike {
  membershipId: string;
  startDate: string;
  endDate: string;
  status: string;
}

const idOf = (x: { _id?: string; id?: string }) => x._id ?? x.id ?? '';

export function isOnApprovedLeave(leaves: readonly LeaveLike[], membershipId: string, date: string): boolean {
  return leaves.some((l) => l.membershipId === membershipId && l.status === LeaveStatus.APPROVED && l.startDate <= date && date <= l.endDate);
}

/** Service deja planifie qui chevauche le creneau demande (meme personne, services de nuit compris). */
export function findShiftConflict(
  existing: readonly ShiftLike[],
  candidate: { membershipId: string; date: string; startTime: string; endTime: string },
  ignoreId?: string,
): ShiftLike | null {
  return (
    existing.find(
      (s) =>
        s.status === ShiftStatus.PLANNED &&
        idOf(s) !== ignoreId &&
        s.membershipId === candidate.membershipId &&
        absoluteRange(s)[0] < absoluteRange(candidate)[1] &&
        absoluteRange(candidate)[0] < absoluteRange(s)[1],
    ) ?? null
  );
}

/** Minutes planifiees (services non annules) par personne. */
export function plannedMinutesByMember(shifts: readonly ShiftLike[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of shifts) {
    if (s.status !== ShiftStatus.PLANNED) continue;
    out.set(s.membershipId, (out.get(s.membershipId) ?? 0) + shiftMinutes(s.startTime, s.endTime));
  }
  return out;
}

/** Minutes pointees par personne ; une session ouverte compte jusqu'a `now`. */
export function workedMinutesByMember(entries: readonly EntryLike[], now: Date): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of entries) {
    const end = e.clockOutAt ?? now;
    const minutes = Math.min(minutesBetween(e.clockInAt, end), STAFF_RULES.maxOpenMinutes);
    out.set(e.membershipId, (out.get(e.membershipId) ?? 0) + minutes);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Anomalies de pointage
// ---------------------------------------------------------------------------

export const AnomalyType = {
  LATE: 'LATE',
  EARLY_LEAVE: 'EARLY_LEAVE',
  NO_SHOW: 'NO_SHOW',
  MISSING_CLOCK_OUT: 'MISSING_CLOCK_OUT',
  LONG_DAY: 'LONG_DAY',
} as const;
export type AnomalyType = (typeof AnomalyType)[keyof typeof AnomalyType];

export interface Anomaly {
  type: AnomalyType;
  membershipId: string;
  date: string;
  /** Minutes de retard, de depart anticipe ou de travail selon le type. */
  minutes: number | null;
  shiftId: string | null;
  entryId: string | null;
}

export function detectAnomalies(input: {
  shifts: readonly ShiftLike[];
  entries: readonly EntryLike[];
  leaves: readonly LeaveLike[];
  timeZone: string;
  now: Date;
  toleranceMinutes?: number;
  maxDayMinutes?: number;
}): Anomaly[] {
  const tol = input.toleranceMinutes ?? STAFF_RULES.toleranceMinutes;
  const maxDay = input.maxDayMinutes ?? STAFF_RULES.maxDayMinutes;
  const out: Anomaly[] = [];

  // 1) Comparaison service par service.
  for (const shift of input.shifts) {
    if (shift.status !== ShiftStatus.PLANNED) continue;
    const start = zonedToUtc(shift.date, shift.startTime, input.timeZone);
    const end = zonedToUtc(shiftEndDate(shift), shift.endTime, input.timeZone);
    if (start.getTime() > input.now.getTime()) continue; // service pas encore commence
    const windowStart = start.getTime() - STAFF_RULES.earlyClockInMinutes * 60_000;
    const entry = input.entries
      .filter((e) => e.membershipId === shift.membershipId && e.clockInAt.getTime() >= windowStart && e.clockInAt.getTime() < end.getTime())
      .sort((a, b) => a.clockInAt.getTime() - b.clockInAt.getTime())[0];

    if (!entry) {
      if (end.getTime() < input.now.getTime() && !isOnApprovedLeave(input.leaves, shift.membershipId, shift.date)) {
        out.push({ type: AnomalyType.NO_SHOW, membershipId: shift.membershipId, date: shift.date, minutes: null, shiftId: idOf(shift), entryId: null });
      }
      continue;
    }
    const late = minutesBetween(start, entry.clockInAt);
    if (late > tol) {
      out.push({ type: AnomalyType.LATE, membershipId: shift.membershipId, date: shift.date, minutes: late, shiftId: idOf(shift), entryId: idOf(entry) });
    }
    if (entry.clockOutAt) {
      const early = minutesBetween(entry.clockOutAt, end);
      if (early > tol) {
        out.push({ type: AnomalyType.EARLY_LEAVE, membershipId: shift.membershipId, date: shift.date, minutes: early, shiftId: idOf(shift), entryId: idOf(entry) });
      }
    }
  }

  // 2) Sessions oubliees ouvertes.
  for (const e of input.entries) {
    if (e.clockOutAt) continue;
    if (minutesBetween(e.clockInAt, input.now) > STAFF_RULES.maxOpenMinutes) {
      out.push({ type: AnomalyType.MISSING_CLOCK_OUT, membershipId: e.membershipId, date: e.date, minutes: null, shiftId: null, entryId: idOf(e) });
    }
  }

  // 3) Journees trop longues (somme par personne et par jour, sessions terminees).
  const perDay = new Map<string, number>();
  for (const e of input.entries) {
    if (!e.clockOutAt) continue;
    const key = `${e.membershipId}|${e.date}`;
    perDay.set(key, (perDay.get(key) ?? 0) + minutesBetween(e.clockInAt, e.clockOutAt));
  }
  for (const [key, minutes] of perDay) {
    if (minutes > maxDay) {
      const [membershipId, date] = key.split('|');
      out.push({ type: AnomalyType.LONG_DAY, membershipId, date, minutes, shiftId: null, entryId: null });
    }
  }

  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.type.localeCompare(b.type)));
}

// ---------------------------------------------------------------------------
// Proposition de planning (assistant)
// ---------------------------------------------------------------------------

export interface StaffMemberLike {
  membershipId: string;
  position: string | null;
  weeklyHours: number;
}

export interface PlanningNeed {
  position: string;
  slot: ServiceSlot;
  count: number;
}

export interface ProposedShift {
  membershipId: string;
  date: string;
  startTime: string;
  endTime: string;
  position: string;
  slot: ServiceSlot;
}

export interface UnfilledNeed {
  date: string;
  slot: ServiceSlot;
  position: string;
  missing: number;
}

/**
 * Propose un planning : pour chaque jour, service et poste, choisit les personnes les
 * MOINS chargees de la semaine, en respectant les conges valides, l'absence de
 * chevauchement, le volume hebdomadaire du contrat et un nombre maximal de jours.
 * Methode deterministe (memes donnees -> meme resultat) : le patron relit et applique.
 */
export function suggestPlanning(input: {
  dates: readonly string[];
  needs: readonly PlanningNeed[];
  staff: readonly StaffMemberLike[];
  existingShifts: readonly ShiftLike[];
  leaves: readonly LeaveLike[];
}): { proposals: ProposedShift[]; unfilled: UnfilledNeed[] } {
  const inRange = new Set(input.dates);
  const planned = input.existingShifts.filter((s) => s.status === ShiftStatus.PLANNED && inRange.has(s.date));
  const minutes = new Map<string, number>();
  const days = new Map<string, Set<string>>();
  const book = (s: { membershipId: string; date: string; startTime: string; endTime: string }) => {
    minutes.set(s.membershipId, (minutes.get(s.membershipId) ?? 0) + shiftMinutes(s.startTime, s.endTime));
    if (!days.has(s.membershipId)) days.set(s.membershipId, new Set());
    days.get(s.membershipId)!.add(s.date);
  };
  for (const s of planned) book(s);

  const proposals: ProposedShift[] = [];
  const unfilled: UnfilledNeed[] = [];
  const taken: ShiftLike[] = [...planned];

  for (const date of [...input.dates].sort()) {
    for (const slot of [ServiceSlot.MIDI, ServiceSlot.SOIR]) {
      const times = SLOT_TIMES[slot];
      for (const need of input.needs.filter((n) => n.slot === slot)) {
        // Services deja presents sur ce creneau et ce poste : ils comptent comme couverts.
        const covered = planned.filter((s) => s.date === date && s.position === need.position && s.startTime === times.start).length
          + proposals.filter((p) => p.date === date && p.slot === slot && p.position === need.position).length;
        let missing = Math.max(0, need.count - covered);
        const slotMinutes = shiftMinutes(times.start, times.end);

        const candidates = input.staff
          .filter((m) => m.position === need.position)
          .filter((m) => !isOnApprovedLeave(input.leaves, m.membershipId, date))
          .filter((m) => !findShiftConflict(taken, { membershipId: m.membershipId, date, startTime: times.start, endTime: times.end }))
          .filter((m) => (minutes.get(m.membershipId) ?? 0) + slotMinutes <= m.weeklyHours * 60)
          .filter((m) => {
            const d = days.get(m.membershipId);
            return d?.has(date) || (d?.size ?? 0) < STAFF_RULES.maxDaysPerWeek;
          })
          .sort(
            (a, b) =>
              (minutes.get(a.membershipId) ?? 0) - (minutes.get(b.membershipId) ?? 0) ||
              (days.get(a.membershipId)?.size ?? 0) - (days.get(b.membershipId)?.size ?? 0) ||
              a.membershipId.localeCompare(b.membershipId),
          );

        for (const m of candidates) {
          if (missing <= 0) break;
          const p: ProposedShift = { membershipId: m.membershipId, date, startTime: times.start, endTime: times.end, position: need.position, slot };
          proposals.push(p);
          taken.push({ ...p, status: ShiftStatus.PLANNED });
          book(p);
          missing--;
        }
        if (missing > 0) unfilled.push({ date, slot, position: need.position, missing });
      }
    }
  }
  return { proposals, unfilled };
}

/* ------------------------------------------------------------------ */
/* Impact d'une demande de conge (aide a la decision du patron)        */
/* ------------------------------------------------------------------ */

export type ImpactLevel = 'OK' | 'ATTENTION' | 'CRITIQUE';

export interface ImpactShift {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  position: string;
  slot: string | null;
  /** Collegues du meme poste deja planifies sur ce creneau (hors personnes en conge valide ce jour-la). */
  coveredBy: number;
  /** Personne d'autre pour tenir ce poste sur ce creneau : l'equipe serait a decouvert. */
  uncovered: boolean;
}

export interface LeaveImpact {
  level: ImpactLevel;
  shifts: ImpactShift[];
  uncoveredCount: number;
  /** Collegues du meme poste deja en conge (valide) pendant la periode. */
  sameRoleOff: { membershipId: string; startDate: string; endDate: string }[];
  /** Autres demandes en attente qui touchent la meme periode. */
  pendingOverlaps: { membershipId: string; startDate: string; endDate: string; samePosition: boolean }[];
  /** Plus grand nombre de personnes absentes le meme jour, cette demande comprise. */
  peakAbsent: number;
  headcount: number;
}

/**
 * Calcule, SANS rien modifier, ce qui change si la demande est validee.
 * Fonction pure : memes entrees, memes sorties (testable sans base de donnees).
 */
export function computeLeaveImpact(input: {
  leave: { membershipId: string; startDate: string; endDate: string };
  requesterPosition: string;
  /** Services planifies (statut PLANNED) de TOUTE l'equipe sur la periode. */
  shifts: readonly (ShiftLike & { slot?: string | null })[];
  /** Autres demandes (validees ou en attente) qui touchent la periode, sans la demande etudiee. */
  leaves: readonly LeaveLike[];
  /** Personnel actif et pointe : identifiant + poste. */
  members: readonly { membershipId: string; position: string }[];
}): LeaveImpact {
  const { leave, requesterPosition, shifts, leaves, members } = input;
  const positionOf = new Map(members.map((m) => [m.membershipId, m.position]));
  const dates = eachDate(leave.startDate, leave.endDate);

  const mine = shifts
    .filter((s) => s.status === ShiftStatus.PLANNED && s.membershipId === leave.membershipId && s.date >= leave.startDate && s.date <= leave.endDate)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));

  const impactShifts: ImpactShift[] = mine.map((s) => {
    const position = s.position ?? requesterPosition;
    const coveredBy = shifts.filter(
      (o) =>
        o.status === ShiftStatus.PLANNED &&
        o.membershipId !== leave.membershipId &&
        (o.position ?? positionOf.get(o.membershipId)) === position &&
        // Comparaison en minutes absolues : un service de nuit deborde sur le lendemain.
        absoluteRange(o)[0] < absoluteRange(s)[1] &&
        absoluteRange(s)[0] < absoluteRange(o)[1] &&
        !isOnApprovedLeave(leaves, o.membershipId, s.date),
    ).length;
    return {
      id: idOf(s),
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      position,
      slot: s.slot ?? null,
      coveredBy,
      uncovered: coveredBy === 0,
    };
  });

  const sameRoleOff = leaves
    .filter(
      (l) =>
        l.status === LeaveStatus.APPROVED &&
        l.membershipId !== leave.membershipId &&
        positionOf.get(l.membershipId) === requesterPosition &&
        rangesOverlap(l.startDate, l.endDate, leave.startDate, leave.endDate),
    )
    .map((l) => ({ membershipId: l.membershipId, startDate: l.startDate, endDate: l.endDate }));

  const pendingOverlaps = leaves
    .filter((l) => l.status === LeaveStatus.PENDING && l.membershipId !== leave.membershipId && rangesOverlap(l.startDate, l.endDate, leave.startDate, leave.endDate))
    .map((l) => ({
      membershipId: l.membershipId,
      startDate: l.startDate,
      endDate: l.endDate,
      samePosition: positionOf.get(l.membershipId) === requesterPosition,
    }));

  let peakAbsent = 1;
  for (const d of dates) {
    const others = new Set(
      leaves.filter((l) => l.status === LeaveStatus.APPROVED && l.membershipId !== leave.membershipId && l.startDate <= d && d <= l.endDate).map((l) => l.membershipId),
    ).size;
    peakAbsent = Math.max(peakAbsent, others + 1);
  }

  const uncoveredCount = impactShifts.filter((s) => s.uncovered).length;
  const headcount = members.length;
  let level: ImpactLevel = 'OK';
  if (uncoveredCount > 0) level = 'CRITIQUE';
  else if (impactShifts.length > 0 || sameRoleOff.length > 0 || pendingOverlaps.some((p) => p.samePosition) || (headcount > 1 && peakAbsent * 2 > headcount)) level = 'ATTENTION';

  return { level, shifts: impactShifts, uncoveredCount, sameRoleOff, pendingOverlaps, peakAbsent, headcount };
}

// ---------------------------------------------------------------------------
// Solde de conges payes
// ---------------------------------------------------------------------------

export interface LeaveBalance {
  year: number;
  /** Jours de conge paye accordes pour l'annee. */
  allowance: number;
  /** Jours deja valides. */
  used: number;
  /** Jours demandes, en attente de decision (deja reserves). */
  pending: number;
  /** allowance - used - pending (jamais negatif a l'affichage). */
  remaining: number;
}

/**
 * Solde de conges payes d'une personne pour une annee. Seuls les conges payes comptent
 * (la maladie et le sans solde ne consomment pas le solde). Les demandes en attente sont
 * deja deduites : on ne peut pas demander deux fois les memes jours.
 * shortcut: un conge est compte sur l'annee de son debut, a decouper par annee si besoin.
 */
export function paidLeaveBalance(
  leaves: readonly (LeaveLike & { type: string; days: number })[],
  membershipId: string,
  allowance: number,
  year: number,
): LeaveBalance {
  let used = 0;
  let pending = 0;
  for (const l of leaves) {
    if (l.membershipId !== membershipId || l.type !== LeaveType.CONGE_PAYE || Number(l.startDate.slice(0, 4)) !== year) continue;
    if (l.status === LeaveStatus.APPROVED) used += l.days;
    else if (l.status === LeaveStatus.PENDING) pending += l.days;
  }
  return { year, allowance, used, pending, remaining: Math.max(0, allowance - used - pending) };
}

// ---------------------------------------------------------------------------
// Export mensuel des heures (paie)
// ---------------------------------------------------------------------------

/** Nombre de jours d'un conge compris dans la periode [from, to]. */
export function leaveDaysWithin(leave: { startDate: string; endDate: string }, from: string, to: string): number {
  const start = leave.startDate > from ? leave.startDate : from;
  const end = leave.endDate < to ? leave.endDate : to;
  return start > end ? 0 : daysInclusive(start, end);
}

/** « 750 » minutes -> « 12,50 » (heures decimales, virgule francaise pour Excel). */
export function hoursFr(minutes: number): string {
  return (Math.round((minutes / 60) * 100) / 100).toFixed(2).replace('.', ',');
}

/** Tableau -> CSV lisible par Excel en francais (separateur « ; », guillemets si besoin). */
export function toCsv(rows: readonly (readonly (string | number)[])[]): string {
  const cell = (v: string | number) => {
    const s = String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------------------
// Rappel de pointage
// ---------------------------------------------------------------------------

/**
 * Vrai quand il faut rappeler a quelqu'un de pointer : son service a commence depuis au moins
 * 10 minutes (moins d'une heure : au-dela le rappel n'a plus de sens) et il n'a pas pointe.
 */
export function isClockInReminderDue(input: { shiftStart: Date; now: Date; clockedIn: boolean }): boolean {
  if (input.clockedIn) return false;
  const late = (input.now.getTime() - input.shiftStart.getTime()) / 60_000;
  return late >= STAFF_RULES.reminderAfterMinutes && late < STAFF_RULES.reminderWindowMinutes;
}
