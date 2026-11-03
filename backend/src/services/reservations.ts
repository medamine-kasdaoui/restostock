import { randomBytes } from 'node:crypto';
import type { AuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import { DEFAULT_TIMEZONE } from '../lib/settings.defaults';
import type { CreateReservationDto, ReservationsQueryDto } from '../dto/reservation.dto';
import { NotificationType } from '../models/notification';
import { OrganizationModel, OrganizationStatus, type Organization } from '../models/organization';
import { OrganizationType } from '../lib/permissions';
import { RestaurantSettingsModel, type OpeningHoursDay } from '../models/restaurant-settings';
import { RestaurantTableModel, type RestaurantTable } from '../models/restaurant-table';
import {
  ReservationModel,
  ReservationStatus,
  SEAT_HOLDING_STATUSES,
  type Reservation,
} from '../models/reservation';
import { notifyOrgMembers, notifyUser } from './notifications';

/**
 * Reservations de table. TOUTE la disponibilite est recalculee COTE SERVEUR a
 * partir de deux verites :
 *   1. la capacite reelle (somme des tables actives du restaurant) ;
 *   2. les couverts deja occupes par les reservations en PENDING ou CONFIRMED.
 * Le client n'envoie ni capacite ni disponibilite : il envoie une date, une
 * heure et un nombre de couverts, que le serveur re-valide.
 */

const SLOT_MINUTES = 30;
const MIN_LEAD_MINUTES = 30; // on ne reserve pas dans les 30 minutes qui viennent
const MAX_DAYS_AHEAD = 90;

export const RESERVATION_STATUS_LABELS: Record<string, string> = {
  PENDING: 'En attente',
  CONFIRMED: 'Confirmée',
  REJECTED: 'Refusée',
  CANCELLED: 'Annulée',
  COMPLETED: 'Terminée',
};

// ------------------------------------------------------------------ helpers

/** Date AAAA-MM-JJ dans le fuseau du restaurant. */
function dateInTz(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Heure locale HH:mm dans le fuseau du restaurant. */
function timeInTz(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('hour')}:${get('minute')}`;
}

/** AAAA-MM-JJ valide (refuse 2026-02-30) et format correct. */
function isCalendarDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [y, m, d] = date.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return parsed.getUTCFullYear() === y && parsed.getUTCMonth() === m - 1 && parsed.getUTCDate() === d;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function toHHMM(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Index de jour du restaurant : 0 = lundi ... 6 = dimanche (convention openingHours). */
function weekdayIndex(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  // Midi UTC : le jour civil ne depend pas du fuseau local ici.
  return (new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay() + 6) % 7;
}

function isValidTime(time: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(time)) return false;
  const minutes = toMinutes(time);
  return minutes >= 0 && minutes < 24 * 60 && Number(time.slice(3, 5)) < 60;
}

/** Restaurant actif : par slug, ou le seul restaurant de la plateforme. */
export async function resolveRestaurant(slug?: string | null): Promise<Organization> {
  const filter =
    slug && /^[a-z0-9-]{2,60}$/.test(slug)
      ? { slug: slug.toLowerCase(), type: OrganizationType.RESTAURANT, status: OrganizationStatus.ACTIVE }
      : { type: OrganizationType.RESTAURANT, status: OrganizationStatus.ACTIVE };
  const restaurants = await OrganizationModel.find(filter).sort({ createdAt: 1, name: 1 }).limit(2).lean<Organization[]>();
  const restaurant = slug ? restaurants[0] : restaurants[0];
  if (!restaurant) throw Errors.notFound('Restaurant introuvable.');
  return restaurant;
}

interface Slot {
  time: string;
  capacity: number;
  booked: number;
  remaining: number;
  available: boolean;
}

interface Availability {
  date: string;
  open: boolean;
  timezone: string;
  capacity: number;
  slots: Slot[];
  /** Heure d'ouverture / fermeture affichees au client. */
  opening: string | null;
  closing: string | null;
}

async function loadOpeningHours(organizationId: string, date: string) {
  const settings = await RestaurantSettingsModel.findById(organizationId).lean();
  const timezone = settings?.timezone || DEFAULT_TIMEZONE;
  const day: OpeningHoursDay | undefined = settings?.openingHours.find((row) => row.day === weekdayIndex(date));
  return { settings, timezone, day };
}

/** Couverts deja pris pour une date (toutes heures confondues). */
async function bookedByTime(organizationId: string, date: string): Promise<Record<string, number>> {
  const rows = await ReservationModel.find({
    organizationId,
    date,
    status: { $in: [...SEAT_HOLDING_STATUSES] },
  })
    .select('time guests')
    .lean<Reservation[]>();
  const out: Record<string, number> = {};
  for (const row of rows) out[row.time] = (out[row.time] ?? 0) + row.guests;
  return out;
}

/**
 * Disponibilite d'une date : creneaux proposes + capacite restante par creneau.
 * Appelle aussi par la page publique avant l'ouverture du formulaire.
 */
export async function availability(organizationId: string, date: string): Promise<Availability> {
  if (!isCalendarDate(date)) throw new AppError(400, 'INVALID_DATE', 'Date invalide.');
  const { timezone, day } = await loadOpeningHours(organizationId, date);
  const today = dateInTz(new Date(), timezone);
  if (date < today) throw new AppError(400, 'PAST_DATE', 'Cette date est déjà passée.');
  if (date > addDays(today, MAX_DAYS_AHEAD)) {
    throw new AppError(400, 'DATE_TOO_FAR', `Les réservations sont possibles jusqu'à ${MAX_DAYS_AHEAD} jours à l'avance.`);
  }

  const tables = await RestaurantTableModel.find({ organizationId, active: true }).lean<RestaurantTable[]>();
  const capacity = tables.reduce((sum, table) => sum + table.capacity, 0);
  const empty: Availability = { date, open: false, timezone, capacity, slots: [], opening: null, closing: null };
  if (!day || day.closed || capacity <= 0) return empty;

  const booked = await bookedByTime(organizationId, date);
  const openMinutes = toMinutes(day.open);
  const closeMinutes = toMinutes(day.close);
  const lastStart = closeMinutes - SLOT_MINUTES;
  if (lastStart < openMinutes) return { ...empty, open: true, opening: day.open, closing: day.close };

  const now = new Date();
  const isToday = date === today;
  const nowMinutes = toMinutes(timeInTz(now, timezone)) + MIN_LEAD_MINUTES;

  const slots: Slot[] = [];
  for (let start = openMinutes; start <= lastStart; start += SLOT_MINUTES) {
    if (isToday && start < nowMinutes) continue; // pas de reserve au dernier moment
    const time = toHHMM(start);
    const taken = booked[time] ?? 0;
    const remaining = Math.max(0, capacity - taken);
    slots.push({ time, capacity, booked: taken, remaining, available: remaining > 0 });
  }
  return { date, open: true, timezone, capacity, slots, opening: day.open, closing: day.close };
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}

// ------------------------------------------------------------------- Lecture

function view(row: Reservation, tables: RestaurantTable[] = []) {
  const byId = new Map(tables.map((table) => [table._id, table]));
  return {
    id: row._id,
    reference: row.reference,
    name: row.name,
    phone: row.phone,
    date: row.date,
    time: row.time,
    guests: row.guests,
    note: row.note ?? null,
    status: row.status,
    statusLabel: RESERVATION_STATUS_LABELS[row.status] ?? row.status,
    statusReason: row.statusReason ?? null,
    tables: (row.tableIds ?? []).map((id) => byId.get(id)?.label ?? null).filter((label): label is string => Boolean(label)),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    confirmedAt: row.confirmedAt ?? null,
    cancelledAt: row.cancelledAt ?? null,
  };
}

/** « Mes reservations » : uniquement celles du client connecte (jamais celles des autres). */
export async function listMine(auth: AuthContext, query: ReservationsQueryDto) {
  const scope = query.scope ?? 'upcoming';
  const today = dateInTz(new Date(), DEFAULT_TIMEZONE);
  const filter: Record<string, unknown> = { customerId: auth.userId };
  if (scope === 'upcoming') filter.date = { $gte: today };
  if (scope === 'past') filter.date = { $lt: today };

  const rows = await ReservationModel.find(filter).sort({ date: 1, time: 1 }).limit(100).lean<Reservation[]>();
  const tableIds = [...new Set(rows.flatMap((row) => row.tableIds ?? []))];
  const tables = tableIds.length
    ? await RestaurantTableModel.find({ _id: { $in: tableIds } }).lean<RestaurantTable[]>()
    : [];
  return { items: rows.map((row) => view(row, tables)), total: rows.length };
}

/** Une reservation : 404 si elle appartient a un autre client (jamais 403). */
export async function getMine(auth: AuthContext, id: string): Promise<Reservation> {
  const row = await ReservationModel.findById(id).lean<Reservation>();
  if (!row || row.customerId !== auth.userId) throw Errors.notFound('Réservation introuvable.');
  return row;
}

// ------------------------------------------------------------------ Ecriture

function assertBookable(availabilityResult: Availability, time: string, guests: number): void {
  if (!availabilityResult.open) throw new AppError(409, 'RESTAURANT_CLOSED', 'Le restaurant est fermé à cette date.');
  const slot = availabilityResult.slots.find((row) => row.time === time);
  if (!slot) {
    throw new AppError(400, 'SLOT_UNAVAILABLE', "Ce créneau n'est pas disponible. Choisissez une heure proposée par le restaurant.");
  }
  if (slot.remaining < guests) {
    throw new AppError(
      409,
      'SLOT_FULL',
      slot.remaining === 0
        ? `Complet : plus aucun couvert libre à ${time}.`
        : `Il ne reste que ${slot.remaining} couvert(s) à ${time}. Réduisez le nombre de couverts ou choisissez un autre horaire.`,
    );
  }
}

/** Attribution gloutonne de tables : capacite totale suffisante => toujours une affectation possible. */
function assignTables(tables: RestaurantTable[], guests: number): string[] {
  const chosen: string[] = [];
  let seats = 0;
  for (const table of tables) {
    if (seats >= guests) break;
    chosen.push(table._id);
    seats += table.capacity;
  }
  return chosen;
}

async function nextReference(organizationId: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = `RES-${randomBytes(3).toString('hex').toUpperCase()}`;
    const clash = await ReservationModel.exists({ organizationId, reference });
    if (!clash) return reference;
  }
  throw new AppError(500, 'REFERENCE_CONFLICT', 'Impossible de générer une référence. Réessayez.');
}

/**
 * Creation d'une reservation. Double protection anti surbooking :
 *  - AVANT : la capacite restante du creneau est recalculee (tables actives - reserves) ;
 *  - APRES : le total est re-verifie sur le document cree ; au moindre depassement
 *    (deux clients simultanes), la reservation est retiree et le client est 409.
 */
export async function create(auth: AuthContext, dto: CreateReservationDto, slug?: string | null) {
  if (!isCalendarDate(dto.date) || !isValidTime(dto.time)) {
    throw new AppError(400, 'INVALID_SLOT', 'Date ou heure invalide.');
  }
  const restaurant = await resolveRestaurant(slug);
  const current = await availability(restaurant._id, dto.date);
  assertBookable(current, dto.time, dto.guests);

  const tables = await RestaurantTableModel.find({ organizationId: restaurant._id, active: true })
    .sort({ capacity: 1, label: 1 })
    .lean<RestaurantTable[]>();

  const reference = await nextReference(restaurant._id);
  const created = await ReservationModel.create({
    organizationId: restaurant._id,
    customerId: auth.userId,
    reference,
    name: dto.name,
    phone: dto.phone,
    date: dto.date,
    time: dto.time,
    guests: dto.guests,
    note: dto.note ?? null,
    status: ReservationStatus.PENDING,
    tableIds: assignTables(tables, dto.guests),
  });

  // Re-controle post-insertion : coupe la course entre deux reservations simultanees.
  const total = tables.reduce((sum, table) => sum + table.capacity, 0);
  const taken = await ReservationModel.aggregate<{ total: number }>([
    {
      $match: {
        organizationId: restaurant._id,
        date: dto.date,
        time: dto.time,
        status: { $in: [...SEAT_HOLDING_STATUSES] },
      },
    },
    { $group: { _id: null, total: { $sum: '$guests' } } },
  ]);
  if ((taken[0]?.total ?? 0) > total) {
    await ReservationModel.deleteOne({ _id: created._id, status: ReservationStatus.PENDING });
    throw new AppError(409, 'SLOT_FULL', 'Ce créneau vient d’être completé. Choisissez un autre horaire.');
  }

  // Module Notifications (best effort) : l'equipe voit la demande arriver, le
  // client recoit son accuse de reception (la confirmation reste humaine).
  await notifyOrgMembers(restaurant._id, {
    type: NotificationType.RESERVATION_CREATED,
    title: 'Nouvelle réservation',
    body: `${reference} · ${dto.date} à ${dto.time} · ${dto.guests} couverts · ${dto.name}`,
    link: null,
    organizationId: restaurant._id,
  });
  await notifyUser(auth.userId, {
    type: NotificationType.RESERVATION_RECEIVED,
    title: `Réservation ${reference} reçue`,
    body: `Votre demande du ${dto.date} à ${dto.time} (${dto.guests} couverts) est en attente de confirmation.`,
    link: '/client/reservations',
    organizationId: restaurant._id,
  });

  return {
    ...view(created.toObject(), tables),
    restaurant: { name: restaurant.name, address: restaurant.address ?? null },
  };
}

/** Annulation par le client : uniquement sa propre reservation, tant qu’elle n’est pas terminée. */
export async function cancel(auth: AuthContext, id: string, reason?: string) {
  const row = await getMine(auth, id);
  if (row.status === ReservationStatus.CANCELLED || row.status === ReservationStatus.REJECTED || row.status === ReservationStatus.COMPLETED) {
    throw new AppError(409, 'RESERVATION_CLOSED', `Cette réservation est déjà « ${RESERVATION_STATUS_LABELS[row.status]} ».`);
  }
  const updated = await ReservationModel.findOneAndUpdate(
    { _id: id, customerId: auth.userId, status: { $in: [ReservationStatus.PENDING, ReservationStatus.CONFIRMED] } },
    { $set: { status: ReservationStatus.CANCELLED, statusReason: reason ?? 'Annulée par le client.', cancelledAt: new Date() } },
    { new: true },
  ).lean<Reservation>();
  if (!updated) throw Errors.notFound('Réservation introuvable.');
  return view(updated);
}
