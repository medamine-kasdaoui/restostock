import { createHash, randomBytes } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { AppError, Errors } from '../lib/errors';
import type { AuthContext, OrganizationAuthContext } from '../lib/auth-context';
import { DEFAULT_TIMEZONE } from '../lib/settings.defaults';
import { Permission, OrganizationType, type Permission as PermissionName } from '../lib/permissions';
import { QueueCounterModel, QueueEntryModel, QueueEntryStatus, QueueSettingsModel, type QueueEntry, type QueueSettings } from '../models/queue';
import { RestaurantTableModel, type RestaurantTable } from '../models/restaurant-table';
import { ReservationModel, SEAT_HOLDING_STATUSES, type Reservation } from '../models/reservation';
import { RestaurantSettingsModel } from '../models/restaurant-settings';
import { OrganizationModel } from '../models/organization';
import { resolveRestaurant } from './reservations';
import { businessDateAt, incrementDailyNumber } from './daily-numbering';
import { estimateQueueWaitMinutes, liveTableState, QUEUE_CALL_WINDOW_MS, QUEUE_LIVE_STATUSES, QUEUE_WAITING_STATUSES, tableCanHostParty } from '../lib/queue-core';
import { withTransaction } from './transaction';
import { recordAudit } from './audit';
import { AuditAction } from '../lib/audit-actions';
import { clientIp } from '../lib/request-info';
import { SimulatedQueueNotificationAdapter } from './simulated-queue-notification.adapter';
import type { QueueNotificationPort } from './queue-notification.port';
import type { CallQueueEntryDto, CreateQueueTableDto, JoinQueueDto, QueueSettingsDto, RemoveQueueEntryDto, TableStateDto, UpdateQueueTableDto } from '../dto/queue.dto';

const RESERVATION_BUFFER_MINUTES = 15;
const queueNotifier: QueueNotificationPort = new SimulatedQueueNotificationAdapter();

type QueueTableState = 'FREE' | 'OCCUPIED' | 'RESERVED';
type QueueSettingsView = {
  restaurantSlug: string;
  averageOccupancyMinutes: number;
  suspended: boolean;
  suspensionReason: string | null;
};

function assertQueuePermission(auth: OrganizationAuthContext, permission: PermissionName): void {
  if (auth.organizationType !== OrganizationType.RESTAURANT) throw Errors.notFound('File introuvable.');
  if (!auth.permissions.includes(permission)) throw Errors.forbidden();
}

function requireManage(auth: OrganizationAuthContext): void {
  assertQueuePermission(auth, Permission.QUEUE_MANAGE);
}

function requireConfigure(auth: OrganizationAuthContext): void {
  assertQueuePermission(auth, Permission.QUEUE_CONFIGURE);
}

function settingsValue(settings: QueueSettings | null): Omit<QueueSettingsView, 'restaurantSlug'> {
  return {
    averageOccupancyMinutes: settings?.averageOccupancyMinutes ?? 45,
    suspended: settings?.suspended ?? false,
    suspensionReason: settings?.suspensionReason ?? null,
  };
}

async function organizationTimeZone(organizationId: string): Promise<string> {
  const settings = await RestaurantSettingsModel.findById(organizationId).select('timezone').lean();
  return settings?.timezone || DEFAULT_TIMEZONE;
}

function minutesOfTime(value: string): number {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

function currentMinutes(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? 0);
  return hour * 60 + minute;
}

async function reservationTableIdsNow(organizationId: string, now: Date, averageOccupancyMinutes: number): Promise<Set<string>> {
  const timeZone = await organizationTimeZone(organizationId);
  const today = businessDateAt(now, timeZone);
  const nowMinutes = currentMinutes(now, timeZone);
  const reservations = await ReservationModel.find({ organizationId, date: today, status: { $in: [...SEAT_HOLDING_STATUSES] } })
    .select('time tableIds')
    .lean<Reservation[]>();
  const reserved = new Set<string>();
  for (const reservation of reservations) {
    const start = minutesOfTime(reservation.time);
    if (nowMinutes >= start - RESERVATION_BUFFER_MINUTES && nowMinutes < start + averageOccupancyMinutes) {
      for (const tableId of reservation.tableIds ?? []) reserved.add(tableId);
    }
  }
  return reserved;
}

async function tableViews(organizationId: string, now = new Date()) {
  const [settings, reservedIds, tables] = await Promise.all([
    QueueSettingsModel.findById(organizationId).lean(),
    reservationTableIdsNow(organizationId, now, 45),
    RestaurantTableModel.find({ organizationId }).sort({ capacity: 1, label: 1 }).lean<RestaurantTable[]>(),
  ]);
  const averageOccupancyMinutes = settings?.averageOccupancyMinutes ?? 45;
  // Recalculer avec le réglage courant si celui-ci diffère du défaut.
  const currentReservedIds = averageOccupancyMinutes === 45 ? reservedIds : await reservationTableIdsNow(organizationId, now, averageOccupancyMinutes);
  return tables.map((table) => ({
    id: table._id,
    label: table.label,
    capacity: table.capacity,
    active: table.active,
    state: liveTableState(table.state, !!table.heldByQueueEntryId, currentReservedIds.has(table._id)) as QueueTableState,
    queueEntryId: table.queueEntryId ?? null,
    heldByQueueEntryId: table.heldByQueueEntryId ?? null,
  }));
}

function dailyEntryView(entry: QueueEntry, tableLabel: string | null = null) {
  return {
    id: entry._id,
    businessDate: entry.businessDate,
    dailyNumber: entry.dailyNumber,
    name: entry.customerName,
    partySize: entry.partySize,
    phone: entry.phone ?? null,
    status: entry.status,
    tableId: entry.tableId ?? null,
    tableLabel,
    createdAt: entry.createdAt,
    calledAt: entry.calledAt ?? null,
    callExpiresAt: entry.callExpiresAt ?? null,
    seatedAt: entry.seatedAt ?? null,
    absentAt: entry.absentAt ?? null,
    removedAt: entry.removedAt ?? null,
    statusReason: entry.statusReason ?? null,
  };
}

function hashTrackingToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function positionFor(entry: QueueEntry, liveEntries: QueueEntry[]): number | null {
  if (!QUEUE_WAITING_STATUSES.includes(entry.status as (typeof QUEUE_WAITING_STATUSES)[number])) return null;
  return liveEntries.filter((candidate) => QUEUE_WAITING_STATUSES.includes(candidate.status as (typeof QUEUE_WAITING_STATUSES)[number]) && (candidate.createdAt < entry.createdAt
    || (candidate.createdAt.getTime() === entry.createdAt.getTime() && candidate.dailyNumber < entry.dailyNumber))).length + 1;
}

function waitFor(entry: QueueEntry, liveEntries: QueueEntry[], tables: Array<{ capacity: number; active: boolean; state: QueueTableState }>, averageOccupancyMinutes: number) {
  const position = positionFor(entry, liveEntries);
  if (position === null) return { position: null, groupsAhead: null, estimatedWaitMinutes: null };
  const groupsAhead = Math.max(0, position - 1);
  const suitableTables = tables.filter((table) => table.active && table.state === 'FREE' && tableCanHostParty(entry.partySize, table.capacity)).length;
  return { position, groupsAhead, estimatedWaitMinutes: estimateQueueWaitMinutes(groupsAhead, averageOccupancyMinutes, suitableTables) };
}

async function currentDay(organizationId: string, now: Date) {
  const timeZone = await organizationTimeZone(organizationId);
  return { timeZone, businessDate: businessDateAt(now, timeZone) };
}

/** Les appels expirés sont normalisés lors de toute lecture ou action de file (pas de job résident). */
export async function expireCalledEntries(organizationId: string, now = new Date()): Promise<number> {
  const expired = await QueueEntryModel.find({ organizationId, status: QueueEntryStatus.CALLED, callExpiresAt: { $lte: now } })
    .select('_id')
    .lean<Array<{ _id: string }>>();
  let count = 0;
  for (const candidate of expired) {
    const changed = await withTransaction(async (session) => {
      const result = await QueueEntryModel.updateOne(
        { _id: candidate._id, organizationId, status: QueueEntryStatus.CALLED, callExpiresAt: { $lte: now } },
        { $set: { status: QueueEntryStatus.ABSENT, absentAt: now, statusReason: 'Délai de présentation dépassé.' } },
        { session },
      );
      if (result.modifiedCount) {
        await RestaurantTableModel.updateOne(
          { organizationId, heldByQueueEntryId: candidate._id },
          { $set: { heldByQueueEntryId: null, heldUntil: null } },
          { session },
        );
      }
      return result.modifiedCount;
    });
    count += changed;
  }
  return count;
}

/** Inscription publique; l'identité CLIENT est dérivée de la session, jamais du corps envoyé. */
export async function joinQueue(slug: string, dto: JoinQueueDto, customerId: string | null, now = new Date()) {
  const restaurant = await resolveRestaurant(slug);
  const existingSettings = await QueueSettingsModel.findById(restaurant._id).lean();
  const settings = settingsValue(existingSettings);
  if (settings.suspended) throw new AppError(409, 'QUEUE_SUSPENDED', 'Les inscriptions à la file sont fermées pour le moment.');

  await expireCalledEntries(restaurant._id, now);
  const { businessDate } = await currentDay(restaurant._id, now);
  const tables = await tableViews(restaurant._id, now);
  const token = randomBytes(32).toString('base64url');
  const dailyNumber = await incrementDailyNumber(QueueCounterModel, restaurant._id, businessDate);
  const created = await QueueEntryModel.create({
    organizationId: restaurant._id,
    businessDate,
    dailyNumber,
    customerName: dto.name,
    partySize: dto.partySize,
    phone: dto.phone ?? null,
    customerId,
    status: QueueEntryStatus.WAITING,
    trackingTokenHash: hashTrackingToken(token),
  });

  const priorLiveEntries = await QueueEntryModel.find({
    organizationId: restaurant._id,
    businessDate,
    status: { $in: [...QUEUE_LIVE_STATUSES] },
    _id: { $ne: created._id },
  }).sort({ createdAt: 1, dailyNumber: 1 }).lean<QueueEntry[]>();
  const estimate = waitFor(created.toObject() as QueueEntry, [created.toObject() as QueueEntry, ...priorLiveEntries], tables, settings.averageOccupancyMinutes);
  await recordAudit({
    auth: null,
    organizationId: restaurant._id,
    action: AuditAction.QUEUE_ENTRY_CREATED,
    target: { type: 'QUEUE_ENTRY', id: created._id, label: `File d'attente n° ${dailyNumber}` },
    details: { partySize: dto.partySize, accountLinked: Boolean(customerId) },
  });

  return {
    dailyNumber,
    businessDate,
    position: estimate.position,
    groupsAhead: estimate.groupsAhead,
    estimatedWaitMinutes: estimate.estimatedWaitMinutes,
    status: QueueEntryStatus.WAITING,
    trackingPath: `/attente/suivi/${token}`,
  };
}

/** Lien bearer signé par entropie et vérifié via son empreinte ; ni restaurant ni identifiant ne sont confiés au navigateur. */
export async function trackQueueEntry(token: string, now = new Date()) {
  const trackingTokenHash = hashTrackingToken(token);
  let entry = await QueueEntryModel.findOne({ trackingTokenHash }).select('+phone').lean<QueueEntry>();
  if (!entry) throw Errors.notFound('Passage introuvable.');
  await expireCalledEntries(entry.organizationId, now);
  entry = await QueueEntryModel.findOne({ trackingTokenHash }).select('+phone').lean<QueueEntry>();
  if (!entry) throw Errors.notFound('Passage introuvable.');

  const [settingsDoc, liveEntries, tables, table] = await Promise.all([
    QueueSettingsModel.findById(entry.organizationId).lean(),
    QueueEntryModel.find({ organizationId: entry.organizationId, businessDate: entry.businessDate, status: { $in: [...QUEUE_LIVE_STATUSES] } })
      .sort({ createdAt: 1, dailyNumber: 1 }).lean<QueueEntry[]>(),
    tableViews(entry.organizationId, now),
    entry.tableId ? RestaurantTableModel.findById(entry.tableId).select('label').lean() : null,
  ]);
  const settings = settingsValue(settingsDoc);
  const position = waitFor(entry, liveEntries, tables, settings.averageOccupancyMinutes);
  return {
    ...dailyEntryView(entry, table?.label ?? null),
    position: position.position,
    groupsAhead: position.groupsAhead,
    estimatedWaitMinutes: position.estimatedWaitMinutes,
    estimated: true,
    accountLinked: Boolean(entry.customerId),
  };
}

/** Retrait volontaire au moyen du jeton privé connu du seul client. */
export async function leaveQueueByToken(token: string, now = new Date()) {
  const trackingTokenHash = hashTrackingToken(token);
  const initial = await QueueEntryModel.findOne({ trackingTokenHash }).select('_id organizationId status').lean<{ _id: string; organizationId: string; status: QueueEntry['status'] }>();
  if (!initial) throw Errors.notFound('Passage introuvable.');
  await expireCalledEntries(initial.organizationId, now);

  const result = await withTransaction(async (session) => {
    const entry = await QueueEntryModel.findOne({ trackingTokenHash }).session(session).lean<QueueEntry>();
    if (!entry) throw Errors.notFound('Passage introuvable.');
    if (entry.status === QueueEntryStatus.SEATED) throw new AppError(409, 'QUEUE_ENTRY_SEATED', 'Votre groupe est déjà installé à table.');
    if (entry.status === QueueEntryStatus.REMOVED || entry.status === QueueEntryStatus.ABSENT) return { entry, changed: false };
    if (entry.status !== QueueEntryStatus.WAITING && entry.status !== QueueEntryStatus.CALLED) {
      throw new AppError(409, 'QUEUE_ENTRY_CLOSED', 'Ce passage ne peut plus être retiré.');
    }
    const updated = await QueueEntryModel.findOneAndUpdate(
      { _id: entry._id, organizationId: entry.organizationId, status: { $in: [QueueEntryStatus.WAITING, QueueEntryStatus.CALLED] } },
      { $set: { status: QueueEntryStatus.REMOVED, removedAt: now, statusReason: 'Retrait volontaire par le client.' } },
      { new: true, session },
    ).lean<QueueEntry>();
    if (!updated) throw new AppError(409, 'QUEUE_ENTRY_CHANGED', 'Ce passage vient d’être modifié. Actualisez la page.');
    if (entry.status === QueueEntryStatus.CALLED) {
      await RestaurantTableModel.updateOne(
        { organizationId: entry.organizationId, heldByQueueEntryId: entry._id },
        { $set: { heldByQueueEntryId: null, heldUntil: null } },
        { session },
      );
    }
    return { entry: updated, changed: true };
  });

  if (result.changed) {
    await recordAudit({
      auth: null,
      organizationId: result.entry.organizationId,
      action: AuditAction.QUEUE_ENTRY_REMOVED,
      target: { type: 'QUEUE_ENTRY', id: result.entry._id, label: `File d'attente n° ${result.entry.dailyNumber}` },
      details: { reason: 'Retrait volontaire par le client.' },
    });
  }
  return dailyEntryView(result.entry);
}

/** Écran d'entrée public : aucun nom, téléphone, identifiant de passage ni jeton n'est exposé. */
export async function publicQueueDisplay(slug: string, now = new Date()) {
  const restaurant = await resolveRestaurant(slug);
  await expireCalledEntries(restaurant._id, now);
  const { businessDate } = await currentDay(restaurant._id, now);
  const [settingsDoc, entries, tables] = await Promise.all([
    QueueSettingsModel.findById(restaurant._id).lean(),
    QueueEntryModel.find({ organizationId: restaurant._id, businessDate, status: { $in: [...QUEUE_LIVE_STATUSES] } })
      .sort({ createdAt: 1, dailyNumber: 1 }).lean<QueueEntry[]>(),
    tableViews(restaurant._id, now),
  ]);
  const settings = settingsValue(settingsDoc);
  const waiting = entries.filter((entry) => entry.status === QueueEntryStatus.WAITING);
  const called = entries.filter((entry) => entry.status === QueueEntryStatus.CALLED).slice(-4).map((entry) => entry.dailyNumber);
  const avgPartySize = waiting.length ? Math.max(1, Math.round(waiting.reduce((sum, row) => sum + row.partySize, 0) / waiting.length)) : 2;
  const suitable = tables.filter((table) => table.active && table.state === 'FREE' && table.capacity >= avgPartySize).length;
  const estimatedWaitMinutes = estimateQueueWaitMinutes(waiting.length, settings.averageOccupancyMinutes, suitable);
  return {
    restaurantName: restaurant.name,
    businessDate,
    suspended: settings.suspended,
    waitingGroups: waiting.length,
    peopleWaiting: waiting.reduce((sum, entry) => sum + entry.partySize, 0),
    calledNumbers: called,
    freeTables: tables.filter((table) => table.state === 'FREE').map((table) => ({ label: table.label, capacity: table.capacity })),
    estimatedWaitMinutes,
    estimateDisclaimer: 'Cette durée est une estimation et peut varier selon le service.',
  };
}

async function entryInRestaurant(auth: OrganizationAuthContext, id: string, session?: import('mongoose').ClientSession) {
  const query = QueueEntryModel.findOne({ _id: id, organizationId: auth.organizationId });
  if (session) query.session(session);
  const entry = await query.select('+phone').lean<QueueEntry>();
  if (!entry) throw Errors.notFound('Passage introuvable.');
  return entry;
}

export async function listQueue(auth: OrganizationAuthContext, now = new Date()) {
  requireManage(auth);
  await expireCalledEntries(auth.organizationId, now);
  const { businessDate } = await currentDay(auth.organizationId, now);
  const [rows, tables] = await Promise.all([
    QueueEntryModel.find({ organizationId: auth.organizationId, businessDate }).select('+phone').sort({ createdAt: 1, dailyNumber: 1 }).limit(200).lean<QueueEntry[]>(),
    tableViews(auth.organizationId, now),
  ]);
  const tableLabels = new Map(tables.map((table) => [table.id, table.label]));
  const items = rows.map((row) => dailyEntryView(row, row.tableId ? tableLabels.get(row.tableId) ?? null : null));
  const live = items.filter((row) => QUEUE_LIVE_STATUSES.includes(row.status as (typeof QUEUE_LIVE_STATUSES)[number]));
  const waiting = items.filter((row) => QUEUE_WAITING_STATUSES.includes(row.status as (typeof QUEUE_WAITING_STATUSES)[number]));
  const waitSettings = settingsValue(await QueueSettingsModel.findById(auth.organizationId).lean());
  const waitingWithNoFit = waiting.filter((row) => !tables.some((table) => table.active && table.state === 'FREE' && table.capacity >= row.partySize));
  return {
    businessDate,
    items,
    tables,
    waitingGroups: waiting.length,
    peopleWaiting: waiting.reduce((sum, row) => sum + row.partySize, 0),
    warnings: waitingWithNoFit.map((row) => ({ dailyNumber: row.dailyNumber, message: `Aucune table libre ne peut accueillir ${row.partySize} personnes.` })),
    settings: waitSettings,
  };
}

export async function getQueueTables(auth: OrganizationAuthContext, now = new Date()) {
  requireManage(auth);
  return { items: await tableViews(auth.organizationId, now) };
}

export async function getQueueSettings(auth: OrganizationAuthContext): Promise<QueueSettingsView> {
  requireManage(auth);
  const [doc, organization] = await Promise.all([
    QueueSettingsModel.findById(auth.organizationId).lean(),
    OrganizationModel.findById(auth.organizationId).select('slug').lean(),
  ]);
  return { restaurantSlug: organization?.slug ?? '', ...settingsValue(doc) };
}

export async function updateQueueSettings(auth: OrganizationAuthContext, dto: QueueSettingsDto, req: NextRequest) {
  requireConfigure(auth);
  const previous = await QueueSettingsModel.findById(auth.organizationId).lean();
  if (dto.suspended === true) {
    const reason = dto.suspensionReason?.trim() || previous?.suspensionReason || '';
    if (reason.length < 10 || reason.length > 300) throw new AppError(400, 'VALIDATION_ERROR', 'Le motif de suspension doit contenir entre 10 et 300 caractères.');
  } else if (dto.suspensionReason) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Le motif est accepté uniquement lors de la suspension.');
  }
  const set: Record<string, unknown> = {};
  if (dto.averageOccupancyMinutes !== undefined) set.averageOccupancyMinutes = dto.averageOccupancyMinutes;
  if (dto.suspended === true) {
    set.suspended = true;
    set.suspensionReason = dto.suspensionReason?.trim() || previous?.suspensionReason;
  }
  if (dto.suspended === false) {
    set.suspended = false;
    set.suspensionReason = null;
  }
  if (!Object.keys(set).length) throw new AppError(400, 'VALIDATION_ERROR', 'Aucun réglage à modifier.');
  const updated = await QueueSettingsModel.findByIdAndUpdate(auth.organizationId, { $set: set }, { new: true, upsert: true, setDefaultsOnInsert: true }).lean();
  await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.QUEUE_SETTINGS_UPDATED, target: { type: 'QUEUE_SETTINGS', id: auth.organizationId }, details: { ...set }, ip: clientIp(req) });
  return { ...settingsValue(updated), restaurantSlug: (await OrganizationModel.findById(auth.organizationId).select('slug').lean())?.slug ?? '' };
}

export async function createQueueTable(auth: OrganizationAuthContext, dto: CreateQueueTableDto, req: NextRequest) {
  requireConfigure(auth);
  try {
    const table = await RestaurantTableModel.create({ organizationId: auth.organizationId, label: dto.label, capacity: dto.capacity, active: true, state: 'FREE' });
    await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.QUEUE_TABLE_CONFIGURED, target: { type: 'RESTAURANT_TABLE', id: table._id, label: table.label }, details: { capacity: table.capacity }, ip: clientIp(req) });
    return { id: table._id, label: table.label, capacity: table.capacity, active: table.active, state: 'FREE' as const };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new AppError(409, 'TABLE_LABEL_TAKEN', 'Une table porte déjà ce nom.');
    throw error;
  }
}

export async function updateQueueTable(auth: OrganizationAuthContext, id: string, dto: UpdateQueueTableDto, req: NextRequest) {
  requireConfigure(auth);
  if (dto.label === undefined && dto.capacity === undefined && dto.active === undefined) throw new AppError(400, 'VALIDATION_ERROR', 'Aucune modification de table.');
  const existing = await RestaurantTableModel.findOne({ _id: id, organizationId: auth.organizationId }).lean<RestaurantTable>();
  if (!existing) throw Errors.notFound('Table introuvable.');
  if (dto.capacity !== undefined || dto.active === false) {
    const settings = settingsValue(await QueueSettingsModel.findById(auth.organizationId).lean());
    const reservedIds = await reservationTableIdsNow(auth.organizationId, new Date(), settings.averageOccupancyMinutes);
    if (reservedIds.has(id)) throw new AppError(409, 'TABLE_RESERVED', 'Une réservation en cours utilise cette table.');
  }
  if ((existing.state === 'OCCUPIED' || existing.heldByQueueEntryId) && (dto.capacity !== undefined || dto.active === false)) {
    throw new AppError(409, 'TABLE_IN_USE', 'Libérez la table avant de modifier sa capacité ou de la retirer.');
  }
  try {
    const updated = await RestaurantTableModel.findOneAndUpdate({ _id: id, organizationId: auth.organizationId }, { $set: dto }, { new: true }).lean<RestaurantTable>();
    if (!updated) throw Errors.notFound('Table introuvable.');
    await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.QUEUE_TABLE_CONFIGURED, target: { type: 'RESTAURANT_TABLE', id, label: updated.label }, details: { capacity: updated.capacity, active: updated.active }, ip: clientIp(req) });
    return { id: updated._id, label: updated.label, capacity: updated.capacity, active: updated.active, state: updated.state ?? 'FREE' };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new AppError(409, 'TABLE_LABEL_TAKEN', 'Une table porte déjà ce nom.');
    throw error;
  }
}

export async function setQueueTableState(auth: OrganizationAuthContext, id: string, dto: TableStateDto, req: NextRequest) {
  requireManage(auth);
  const table = await RestaurantTableModel.findOne({ _id: id, organizationId: auth.organizationId }).lean<RestaurantTable>();
  if (!table) throw Errors.notFound('Table introuvable.');
  if (!table.active) throw new AppError(409, 'TABLE_INACTIVE', 'Cette table a été retirée du plan.');
  if (table.heldByQueueEntryId) throw new AppError(409, 'TABLE_HELD', 'Cette table est retenue pour un groupe appelé.');
  const settings = settingsValue(await QueueSettingsModel.findById(auth.organizationId).lean());
  const reservedIds = await reservationTableIdsNow(auth.organizationId, new Date(), settings.averageOccupancyMinutes);
  if (reservedIds.has(id)) throw new AppError(409, 'TABLE_RESERVED', 'Cette table est réservée pour une réservation en cours.');
  const updated = await RestaurantTableModel.findOneAndUpdate(
    { _id: id, organizationId: auth.organizationId, heldByQueueEntryId: null },
    { $set: { state: dto.state, queueEntryId: null } },
    { new: true },
  ).lean<RestaurantTable>();
  if (!updated) throw new AppError(409, 'TABLE_CHANGED', 'La table vient d’être modifiée. Actualisez la liste.');
  await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.QUEUE_TABLE_STATE_CHANGED, target: { type: 'RESTAURANT_TABLE', id, label: updated.label }, details: { state: dto.state }, ip: clientIp(req) });
  return { id: updated._id, label: updated.label, capacity: updated.capacity, state: dto.state };
}

export async function callQueueEntry(auth: OrganizationAuthContext, id: string, dto: CallQueueEntryDto, req: NextRequest, now = new Date()) {
  requireManage(auth);
  await expireCalledEntries(auth.organizationId, now);
  const entry = await entryInRestaurant(auth, id);
  if (entry.status !== QueueEntryStatus.WAITING) throw new AppError(409, 'QUEUE_ENTRY_NOT_WAITING', 'Seul un groupe en attente peut être appelé.');
  const settings = settingsValue(await QueueSettingsModel.findById(auth.organizationId).lean());
  const table = await RestaurantTableModel.findOne({ _id: dto.tableId, organizationId: auth.organizationId, active: true }).lean<RestaurantTable>();
  if (!table) throw Errors.notFound('Table introuvable.');
  if (!tableCanHostParty(entry.partySize, table.capacity)) throw new AppError(409, 'TABLE_TOO_SMALL', 'La capacité de cette table est insuffisante.');
  const reservedIds = await reservationTableIdsNow(auth.organizationId, now, settings.averageOccupancyMinutes);
  if (table.state === 'OCCUPIED' || table.heldByQueueEntryId || reservedIds.has(table._id)) throw new AppError(409, 'TABLE_UNAVAILABLE', 'Cette table est occupée, retenue ou réservée.');

  const callExpiresAt = new Date(now.getTime() + QUEUE_CALL_WINDOW_MS);
  const called = await withTransaction(async (session) => {
    const held = await RestaurantTableModel.findOneAndUpdate(
      { _id: table._id, organizationId: auth.organizationId, active: true, heldByQueueEntryId: null, $or: [{ state: 'FREE' }, { state: null }, { state: { $exists: false } }] },
      { $set: { heldByQueueEntryId: id, heldUntil: callExpiresAt } },
      { new: true, session },
    ).lean<RestaurantTable>();
    if (!held) throw new AppError(409, 'TABLE_UNAVAILABLE', 'Cette table vient d’être prise. Choisissez-en une autre.');
    const updated = await QueueEntryModel.findOneAndUpdate(
      { _id: id, organizationId: auth.organizationId, status: QueueEntryStatus.WAITING },
      { $set: { status: QueueEntryStatus.CALLED, calledAt: now, callExpiresAt, tableId: table._id, statusReason: null } },
      { new: true, session },
    ).select('+phone').lean<QueueEntry>();
    if (!updated) throw new AppError(409, 'QUEUE_ENTRY_CHANGED', 'Ce groupe vient d’être traité. Actualisez la file.');
    return updated;
  });

  await queueNotifier.sendTableReady({ organizationId: auth.organizationId, queueEntryId: called._id, dailyNumber: called.dailyNumber, phone: called.phone ?? null });
  await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.QUEUE_ENTRY_CALLED, target: { type: 'QUEUE_ENTRY', id, label: `File d'attente n° ${called.dailyNumber}` }, details: { tableId: table._id, expiresAt: callExpiresAt }, ip: clientIp(req) });
  return dailyEntryView(called, table.label);
}

export async function seatQueueEntry(auth: OrganizationAuthContext, id: string, req: NextRequest, now = new Date()) {
  requireManage(auth);
  await expireCalledEntries(auth.organizationId, now);
  const seated = await withTransaction(async (session) => {
    const entry = await entryInRestaurant(auth, id, session);
    if (entry.status !== QueueEntryStatus.CALLED || !entry.tableId || !entry.callExpiresAt || entry.callExpiresAt <= now) {
      throw new AppError(409, 'QUEUE_ENTRY_NOT_CALLABLE', 'Seul un groupe appelé, dans son délai de 5 minutes, peut être installé.');
    }
    const table = await RestaurantTableModel.findOneAndUpdate(
      { _id: entry.tableId, organizationId: auth.organizationId, heldByQueueEntryId: id, $or: [{ state: 'FREE' }, { state: null }, { state: { $exists: false } }] },
      { $set: { state: 'OCCUPIED', queueEntryId: id, heldByQueueEntryId: null, heldUntil: null } },
      { new: true, session },
    ).lean<RestaurantTable>();
    if (!table) throw new AppError(409, 'TABLE_UNAVAILABLE', 'La table retenue n’est plus disponible.');
    const updated = await QueueEntryModel.findOneAndUpdate(
      { _id: id, organizationId: auth.organizationId, status: QueueEntryStatus.CALLED, callExpiresAt: { $gt: now } },
      { $set: { status: QueueEntryStatus.SEATED, seatedAt: now } },
      { new: true, session },
    ).select('+phone').lean<QueueEntry>();
    if (!updated) throw new AppError(409, 'QUEUE_ENTRY_CHANGED', 'Le délai d’appel est terminé.');
    return { entry: updated, table };
  });
  await recordAudit({ auth, organizationId: auth.organizationId, action: AuditAction.QUEUE_ENTRY_SEATED, target: { type: 'QUEUE_ENTRY', id, label: `File d'attente n° ${seated.entry.dailyNumber}` }, details: { tableId: seated.table._id }, ip: clientIp(req) });
  return dailyEntryView(seated.entry, seated.table.label);
}

async function closeQueueEntry(auth: OrganizationAuthContext, id: string, status: 'absent' | 'removed', reason: string | null, req: NextRequest, now = new Date()) {
  requireManage(auth);
  await expireCalledEntries(auth.organizationId, now);
  const closed = await withTransaction(async (session) => {
    const entry = await entryInRestaurant(auth, id, session);
    if (entry.status === QueueEntryStatus.SEATED) throw new AppError(409, 'QUEUE_ENTRY_SEATED', 'Un groupe installé ne peut pas être absent ou retiré de la file.');
    if (![QueueEntryStatus.WAITING, QueueEntryStatus.CALLED].includes(entry.status as 'waiting' | 'called')) {
      throw new AppError(409, 'QUEUE_ENTRY_CLOSED', 'Ce groupe a déjà quitté la file.');
    }
    const target = status === 'absent' ? QueueEntryStatus.ABSENT : QueueEntryStatus.REMOVED;
    const updated = await QueueEntryModel.findOneAndUpdate(
      { _id: id, organizationId: auth.organizationId, status: { $in: [QueueEntryStatus.WAITING, QueueEntryStatus.CALLED] } },
      { $set: { status: target, ...(status === 'absent' ? { absentAt: now } : { removedAt: now }), statusReason: reason } },
      { new: true, session },
    ).select('+phone').lean<QueueEntry>();
    if (!updated) throw new AppError(409, 'QUEUE_ENTRY_CHANGED', 'Ce groupe vient d’être traité. Actualisez la file.');
    if (entry.tableId && entry.status === QueueEntryStatus.CALLED) {
      await RestaurantTableModel.updateOne({ organizationId: auth.organizationId, heldByQueueEntryId: id }, { $set: { heldByQueueEntryId: null, heldUntil: null } }, { session });
    }
    return updated;
  });
  const action = status === 'absent' ? AuditAction.QUEUE_ENTRY_ABSENT : AuditAction.QUEUE_ENTRY_REMOVED;
  await recordAudit({ auth, organizationId: auth.organizationId, action, target: { type: 'QUEUE_ENTRY', id, label: `File d'attente n° ${closed.dailyNumber}` }, details: status === 'removed' ? { reason } : undefined, ip: clientIp(req) });
  return dailyEntryView(closed);
}

export async function markQueueAbsent(auth: OrganizationAuthContext, id: string, req: NextRequest, now = new Date()) {
  return closeQueueEntry(auth, id, 'absent', 'Absent marqué par le caissier.', req, now);
}

export async function removeQueueEntry(auth: OrganizationAuthContext, id: string, dto: RemoveQueueEntryDto, req: NextRequest, now = new Date()) {
  return closeQueueEntry(auth, id, 'removed', dto.reason.trim(), req, now);
}

export async function queueDashboard(auth: OrganizationAuthContext, now = new Date()) {
  requireConfigure(auth);
  await expireCalledEntries(auth.organizationId, now);
  const { businessDate, timeZone } = await currentDay(auth.organizationId, now);
  const [entries, settings] = await Promise.all([
    QueueEntryModel.find({ organizationId: auth.organizationId, businessDate }).lean<QueueEntry[]>(),
    QueueSettingsModel.findById(auth.organizationId).lean(),
  ]);
  const waiting = entries.filter((entry) => QUEUE_WAITING_STATUSES.includes(entry.status as (typeof QUEUE_WAITING_STATUSES)[number]));
  const measured = entries.filter((entry) => entry.calledAt).map((entry) => ({
    minutes: Math.max(0, (entry.calledAt!.getTime() - entry.createdAt.getTime()) / 60_000),
    hour: new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hour12: false }).format(entry.createdAt),
  }));
  const byHour = new Map<string, number[]>();
  for (const row of measured) byHour.set(row.hour, [...(byHour.get(row.hour) ?? []), row.minutes]);
  return {
    businessDate,
    peopleWaiting: waiting.reduce((sum, entry) => sum + entry.partySize, 0),
    groupsWaiting: waiting.length,
    absentCount: entries.filter((entry) => entry.status === QueueEntryStatus.ABSENT).length,
    averageWaitMinutes: measured.length ? Math.round(measured.reduce((sum, row) => sum + row.minutes, 0) / measured.length) : 0,
    averageOccupancyMinutes: settings?.averageOccupancyMinutes ?? 45,
    averageWaitByHour: [...byHour].sort(([left], [right]) => left.localeCompare(right)).map(([hour, values]) => ({
      hour,
      averageWaitMinutes: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length),
      groups: values.length,
    })),
  };
}

export async function clientQueueHistory(auth: AuthContext) {
  if (auth.accountType !== 'CLIENT') throw Errors.forbidden('Un compte client est nécessaire.');
  const entries = await QueueEntryModel.find({ customerId: auth.userId }).select('+phone').sort({ createdAt: -1 }).limit(100).lean<QueueEntry[]>();
  const ids = [...new Set(entries.map((entry) => entry.organizationId))];
  const organizations = ids.length ? await OrganizationModel.find({ _id: { $in: ids } }).select('name').lean() : [];
  const names = new Map(organizations.map((organization) => [organization._id, organization.name]));
  return { items: entries.map((entry) => ({ ...dailyEntryView(entry), restaurantName: names.get(entry.organizationId) ?? 'Restaurant', organizationId: entry.organizationId })) };
}

export async function clientQueueEntry(auth: AuthContext, id: string) {
  if (auth.accountType !== 'CLIENT') throw Errors.forbidden('Un compte client est nécessaire.');
  const entry = await QueueEntryModel.findOne({ _id: id, customerId: auth.userId }).select('+phone').lean<QueueEntry>();
  if (!entry) throw Errors.notFound('Passage introuvable.');
  const table = entry.tableId ? await RestaurantTableModel.findById(entry.tableId).select('label').lean() : null;
  return dailyEntryView(entry, table?.label ?? null);
}

/** Pour le test d'accès direct à une autre entrée : une autre identité reçoit la même 404 qu'un ID absent. */
export async function assertClientOwnsQueueEntry(auth: AuthContext, id: string) {
  return clientQueueEntry(auth, id);
}
