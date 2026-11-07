/**
 * Module Gestion de l'équipe (membre 1) — types de l'API, libelles et petits outils de dates.
 * Les dates sont des chaines "AAAA-MM-JJ" et les heures "HH:MM" dans le fuseau du restaurant ;
 * les pointages sont de vrais instants (ISO). Les regles metier restent dans le backend.
 */

export type StaffPosition = "DIRECTION" | "CUISINE" | "SALLE" | "CAISSE" | "LIVRAISON";
export type ContractType = "CDI" | "CDD" | "SAISONNIER" | "STAGE" | "EXTRA";
export type ServiceSlot = "MIDI" | "SOIR";
export type LeaveType = "CONGE_PAYE" | "MALADIE" | "SANS_SOLDE" | "AUTRE";
export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type AnomalyType = "LATE" | "EARLY_LEAVE" | "NO_SHOW" | "MISSING_CLOCK_OUT" | "LONG_DAY";

export const POSITION_LABELS: Record<StaffPosition, string> = {
  DIRECTION: "Direction",
  CUISINE: "Cuisine",
  SALLE: "Salle",
  CAISSE: "Caisse",
  LIVRAISON: "Livraison",
};
export const CONTRACT_LABELS: Record<ContractType, string> = {
  CDI: "CDI",
  CDD: "CDD",
  SAISONNIER: "Saisonnier",
  STAGE: "Stage",
  EXTRA: "Extra",
};
export const SLOT_LABELS: Record<ServiceSlot, string> = { MIDI: "Midi", SOIR: "Soir" };
export const SLOT_TIMES: Record<ServiceSlot, { start: string; end: string }> = {
  MIDI: { start: "11:00", end: "15:00" },
  SOIR: { start: "18:00", end: "23:00" },
};
export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  CONGE_PAYE: "Congé payé",
  MALADIE: "Arrêt maladie",
  SANS_SOLDE: "Congé sans solde",
  AUTRE: "Autre absence",
};
export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  PENDING: "En attente",
  APPROVED: "Validé",
  REJECTED: "Refusé",
  CANCELLED: "Annulé",
};
export const LEAVE_STATUS_TONE: Record<LeaveStatus, "warning" | "success" | "danger" | "neutral"> = {
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "danger",
  CANCELLED: "neutral",
};
export const ANOMALY_LABELS: Record<AnomalyType, string> = {
  LATE: "Retard",
  EARLY_LEAVE: "Départ anticipé",
  NO_SHOW: "Absence non justifiée",
  MISSING_CLOCK_OUT: "Départ non pointé",
  LONG_DAY: "Journée trop longue",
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
  role: string;
  roleLabel: string;
  status: string;
  hasProfile: boolean;
  profile: ProfileView | null;
  position: StaffPosition;
  weeklyHours: number;
  /** Jours de congé payé par an (fiche, sinon valeur par défaut). */
  annualLeaveDays: number;
}

/** Solde de congés payés de l'année (demandes en attente déjà déduites). */
export interface LeaveBalanceView {
  membershipId: string;
  memberName: string;
  year: number;
  allowance: number;
  used: number;
  pending: number;
  remaining: number;
}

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
  onLeave: boolean;
}

export interface LeaveMarker {
  membershipId: string;
  memberName: string;
  startDate: string;
  endDate: string;
  type: LeaveType;
}

export interface ShiftsResponse {
  shifts: ShiftView[];
  leaves: LeaveMarker[];
}

export interface EntryView {
  id: string;
  membershipId: string;
  memberName: string;
  date: string;
  clockInAt: string;
  clockOutAt: string | null;
  open: boolean;
  minutes: number;
  correctionNote: string | null;
}

export interface MyDayResponse {
  timezone: string;
  today: string;
  membershipId: string;
  /** Faux pour le patron : il dirige, il ne pointe pas. */
  canClockIn: boolean;
  openEntry: EntryView | null;
  todayShifts: ShiftView[];
  recent: EntryView[];
}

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
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  conflictingShifts?: number;
}

export interface DashboardResponse {
  date: string;
  timezone: string;
  headcount: number;
  onDuty: { membershipId: string; name: string; since: string }[];
  expectedToday: { membershipId: string; name: string; startTime: string; endTime: string; position: string; arrived: boolean }[];
  absentToday: { membershipId: string; name: string; leaveType: string }[];
  late: { membershipId: string; name: string; minutes: number; startTime: string }[];
  pendingLeaves: number;
  hoursThisWeek: { membershipId: string; name: string; plannedMinutes: number; workedMinutes: number; contractMinutes: number }[];
  presenceRate30d: number | null;
  anomalies7d: Record<string, number>;
}

export interface AnomaliesResponse {
  from: string;
  to: string;
  items: { type: AnomalyType; membershipId: string; memberName: string; date: string; minutes: number | null }[];
  counts: Record<string, number>;
  summary: { text: string; mode: "ia" | "regles" };
}

export interface ProposedShift {
  membershipId: string;
  memberName: string;
  date: string;
  startTime: string;
  endTime: string;
  position: StaffPosition;
  slot: ServiceSlot;
}

export interface SuggestionResponse {
  weekStart: string;
  proposals: ProposedShift[];
  unfilled: { date: string; slot: ServiceSlot; position: string; missing: number }[];
  perMember: { membershipId: string; name: string; addedMinutes: number; totalMinutes: number; contractMinutes: number }[];
  mode: "regles";
}

export type ImpactLevel = "OK" | "ATTENTION" | "CRITIQUE";

export interface LeaveImpactResponse {
  leaveId: string;
  memberName: string;
  position: StaffPosition;
  startDate: string;
  endDate: string;
  days: number;
  level: ImpactLevel;
  shifts: { id: string; date: string; startTime: string; endTime: string; position: StaffPosition; slot: ServiceSlot | null; coveredBy: number; uncovered: boolean }[];
  uncoveredCount: number;
  sameRoleOff: { name: string; startDate: string; endDate: string }[];
  pendingOverlaps: { name: string; startDate: string; endDate: string; samePosition: boolean }[];
  peakAbsent: number;
  headcount: number;
  summary: { text: string; mode: "ia" | "regles" };
}

export const IMPACT_LABELS: Record<ImpactLevel, string> = {
  OK: "Aucun impact",
  ATTENTION: "À surveiller",
  CRITIQUE: "Équipe à découvert",
};

export interface BulkResponse {
  created: ShiftView[];
  skipped: { index: number; reason: string }[];
  warnings: string[];
}

/* ---------- Dates (chaines AAAA-MM-JJ, calcul en UTC pour eviter tout decalage d'heure d'ete) ---------- */

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isRealDate(value: string | undefined): value is string {
  if (!value || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Lundi de la semaine qui contient `date`. */
export function weekStart(date: string): string {
  const dow = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(date, -dow);
}

export function weekDates(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Date du jour "AAAA-MM-JJ" dans le fuseau du restaurant. */
export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function dayLabel(date: string, style: "short" | "long" = "short"): string {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: style === "long" ? "long" : "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

export function weekLabel(monday: string): string {
  const end = addDays(monday, 6);
  const f = (d: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  return `Du ${f(monday)} au ${f(end)}`;
}

/** Semaine demandee dans l'URL (?semaine=AAAA-MM-JJ) ; a defaut, la semaine en cours. */
export function weekFromParam(param: string | undefined, today: string): string {
  return weekStart(isRealDate(param) ? param : today);
}

/* ---------- Heures ---------- */

export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

export function timeIn(value: string | Date, timeZone: string): string {
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(new Date(value));
}

export function dateTimeIn(value: string | Date, timeZone: string): string {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(new Date(value));
}

/** Instant ISO -> date et heure "locales" du restaurant (pour pre-remplir un formulaire). */
export function toZonedParts(value: string | Date, timeZone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

/** Date + heure du restaurant -> instant ISO (deux passes pour tomber juste autour d'un changement d'heure). */
export function zonedToIso(date: string, time: string, timeZone: string): string {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const wanted = Date.UTC(y, mo - 1, d, h, mi);
  let guess = wanted;
  for (let i = 0; i < 2; i += 1) {
    const p = toZonedParts(new Date(guess), timeZone);
    const [py, pmo, pd] = p.date.split("-").map(Number);
    const [ph, pmi] = p.time.split(":").map(Number);
    guess += wanted - Date.UTC(py, pmo - 1, pd, ph, pmi);
  }
  return new Date(guess).toISOString();
}

/** Teinte stable selon l'identifiant, pour reconnaitre un poste d'un coup d'oeil (en plus du texte). */
export const POSITION_STYLE: Record<StaffPosition, string> = {
  DIRECTION: "bg-violet-50 text-violet-900 ring-violet-200",
  CUISINE: "bg-amber-50 text-amber-900 ring-amber-200",
  SALLE: "bg-sky-50 text-sky-900 ring-sky-200",
  CAISSE: "bg-emerald-50 text-emerald-900 ring-emerald-200",
  LIVRAISON: "bg-rose-50 text-rose-900 ring-rose-200",
};
