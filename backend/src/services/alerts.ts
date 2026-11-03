import type { NextRequest } from 'next/server';
import type { ClientSession } from 'mongoose';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { Errors } from '../lib/errors';
import type { Page } from '../lib/pagination';
import { clientIp } from '../lib/request-info';
import { AuditAction } from '../lib/audit-actions';
import { dec } from '../lib/decimal';
import { recordAudit } from './audit';
import { withTransaction } from './transaction';
import { stockOf } from './stock-calculator';
import { AlertStatus, AlertType, StockAlertModel, type StockAlert } from '../models/stock-alert';
import { IngredientModel, type Ingredient } from '../models/ingredient';
import { LotStatus, StockLotModel } from '../models/stock-lot';
import { NotificationType } from '../models/notification';
import { notifyOrgMembers } from './notifications';

/** Titres de notification par type d'alerte (module Notifications). */
const ALERT_NOTIFICATION_TITLES: Record<AlertType, string> = {
  [AlertType.LOW_STOCK]: 'Stock bas',
  [AlertType.OUT_OF_STOCK]: 'Rupture de stock',
  [AlertType.EXPIRY_SOON]: 'Péremption proche',
  [AlertType.EXPIRED]: 'Lot périmé',
};

export interface AlertView {
  id: string;
  ingredientId: string;
  ingredientName: string;
  type: AlertType;
  message: string;
  status: AlertStatus;
  lotId: string | null;
  createdAt: Date;
  resolvedAt: Date | null;
}

/**
 * Alertes de stock (seuil, peremption). L'evaluation est recalculee apres
 * chaque mouvement/reception : une seule alerte OUVERTE par (ingredient, type)
 * est maintenue en transaction, l'historique RESOLVED est conserve.
 * Port fidele de backend/src/stock/alerts.service.ts.
 */
export async function listAlerts(
  auth: OrganizationAuthContext,
  query: { page: number; pageSize: number; status?: AlertStatus; type?: AlertType },
): Promise<Page<AlertView>> {
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (query.status) filter.status = query.status;
  if (query.type) filter.type = query.type;

  const skip = (query.page - 1) * query.pageSize;
  // Ouvertes d'abord (OPEN < RESOLVED en tri alphabetique), puis plus recentes.
  const [rows, total] = await Promise.all([
    StockAlertModel.find(filter).sort({ status: 1, createdAt: -1, _id: -1 }).skip(skip).limit(query.pageSize),
    StockAlertModel.countDocuments(filter),
  ]);
  const names = await loadIngredientNames(rows.map((a) => a.ingredientId));
  return {
    items: rows.map((a) => toView(a, names)),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

/** Nombre d'alertes ouvertes (pour le badge de navigation). */
export async function openAlertCount(auth: OrganizationAuthContext): Promise<number> {
  return StockAlertModel.countDocuments({ organizationId: auth.organizationId, status: AlertStatus.OPEN });
}

export async function resolveAlert(
  auth: OrganizationAuthContext,
  id: string,
  req: NextRequest,
): Promise<AlertView> {
  return withTransaction(async (session) => {
    const alert = await StockAlertModel.findOne({ _id: id, organizationId: auth.organizationId }).session(session);
    if (!alert) throw Errors.notFound('Alerte introuvable.');
    if (alert.status === AlertStatus.RESOLVED) {
      return toView(alert.toObject(), await loadIngredientNames([alert.ingredientId], session));
    }
    // Ecriture conditionnelle : si une autre requete l'a deja resolue entre-temps,
    // matchedCount vaut 0 et on repond sans re-ecrire (conflit gere en transaction).
    await StockAlertModel.updateOne(
      { _id: alert._id, status: AlertStatus.OPEN },
      { $set: { status: AlertStatus.RESOLVED, resolvedBy: auth.userId, resolvedAt: new Date() } },
      { session },
    );
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.STOCK_ALERT_RESOLVED,
        target: { type: 'ALERT', id: alert._id, label: alert.message },
        ip: clientIp(req),
      },
      session,
    );
    alert.status = AlertStatus.RESOLVED;
    alert.resolvedBy = auth.userId;
    alert.resolvedAt = new Date();
    return toView(alert.toObject(), await loadIngredientNames([alert.ingredientId], session));
  });
}

/**
 * Re-evalue les alertes de certains ingredients (appelee apres un
 * mouvement/reception). Tient la regle "une seule alerte ouverte" en
 * transaction, et ferme celles qui ne s'appliquent plus.
 */
export async function evaluateIngredients(
  session: ClientSession | undefined,
  organizationId: string,
  ingredientIds: string[],
): Promise<void> {
  if (ingredientIds.length === 0) return;
  for (const id of new Set(ingredientIds)) {
    const ingredient = await IngredientModel.findOne({ _id: id, organizationId }).session(session ?? null);
    if (!ingredient) continue;
    const stock = await stockOf(session, organizationId, id);
    await syncThreshold(session, organizationId, ingredient, stock);
    await syncExpiry(session, organizationId, ingredient);
  }
}

/** Seuil de rupture : OUT_OF_STOCK a zero, LOW_STOCK sous minStock. */
async function syncThreshold(
  session: ClientSession | undefined,
  organizationId: string,
  ingredient: Ingredient,
  stock: number,
): Promise<void> {
  const min = Number(ingredient.minStock);
  const wanted: AlertType | null = stock <= 0 ? AlertType.OUT_OF_STOCK : stock < min ? AlertType.LOW_STOCK : null;
  await closeType(session, organizationId, ingredient._id, AlertType.LOW_STOCK, wanted !== AlertType.LOW_STOCK);
  await closeType(session, organizationId, ingredient._id, AlertType.OUT_OF_STOCK, wanted !== AlertType.OUT_OF_STOCK);
  if (!wanted) return;
  const message =
    wanted === AlertType.OUT_OF_STOCK
      ? `Rupture de stock : ${ingredient.name} (0 ${ingredient.baseUnit}).`
      : `Stock bas : ${ingredient.name} (${dec(stock)} / seuil ${ingredient.minStock} ${ingredient.baseUnit}).`;
  await upsertOpen(session, organizationId, ingredient._id, wanted, message, null);
}

/** Peremptions : un lot perime ou proche de l'echeance declenche une alerte par lot. */
async function syncExpiry(
  session: ClientSession | undefined,
  organizationId: string,
  ingredient: Ingredient,
): Promise<void> {
  const lots = await StockLotModel.find({
    organizationId,
    ingredientId: ingredient._id,
    status: LotStatus.ACTIVE,
  }).session(session ?? null);
  const now = Date.now();
  const soonLimit = now + ingredient.expiryWarningDays * 24 * 60 * 60 * 1000;
  for (const lot of lots) {
    if (!lot.expiryDate || Number(lot.remainingQty) <= 0) continue;
    const expiry = lot.expiryDate.getTime();
    const type = expiry <= now ? AlertType.EXPIRED : expiry <= soonLimit ? AlertType.EXPIRY_SOON : null;
    // Ferme les alertes de peremption de CE lot qui ne s'appliquent plus.
    if (!type) {
      await closeLotType(session, organizationId, ingredient._id, lot._id, AlertType.EXPIRED, true);
      await closeLotType(session, organizationId, ingredient._id, lot._id, AlertType.EXPIRY_SOON, true);
      continue;
    }
    const days = Math.ceil((expiry - now) / (24 * 60 * 60 * 1000));
    const message =
      type === AlertType.EXPIRED
        ? `Lot périmé en stock : ${ingredient.name} (lot ${lot.lotNumber}).`
        : `Péremption proche : ${ingredient.name} (lot ${lot.lotNumber}) dans ${days} j.`;
    await upsertOpen(session, organizationId, ingredient._id, type, message, lot._id);
  }
  // Un lot jete/epuise n'a plus d'alerte de peremption ouverte.
  const inactiveLots = lots.filter((l) => Number(l.remainingQty) <= 0);
  for (const lot of inactiveLots) {
    await closeLotType(session, organizationId, ingredient._id, lot._id, AlertType.EXPIRED, true);
    await closeLotType(session, organizationId, ingredient._id, lot._id, AlertType.EXPIRY_SOON, true);
  }
}

async function upsertOpen(
  session: ClientSession | undefined,
  organizationId: string,
  ingredientId: string,
  type: AlertType,
  message: string,
  lotId: string | null,
): Promise<void> {
  const filter: Record<string, unknown> = {
    organizationId,
    ingredientId,
    type,
    status: AlertStatus.OPEN,
    ...(lotId ? { lotId } : {}),
  };
  const existing = await StockAlertModel.findOne(filter).session(session ?? null);
  if (existing) {
    if (existing.message !== message) {
      await StockAlertModel.updateOne({ _id: existing._id }, { $set: { message } }, { session });
    }
    return;
  }
  await StockAlertModel.create(
    [{ organizationId, ingredientId, lotId, type, message, status: AlertStatus.OPEN }],
    { session },
  );
  // Module Notifications : l'alerte est notifiee DANS la transaction, au
  // moment exact ou elle s'ouvre (une interruption plus tard remet tout a zero).
  await notifyOrgMembers(
    organizationId,
    {
      type: NotificationType.STOCK_ALERT,
      title: ALERT_NOTIFICATION_TITLES[type],
      body: message,
      link: '/stock/alertes',
      organizationId,
    },
    { session },
  );
}

async function closeType(
  session: ClientSession | undefined,
  organizationId: string,
  ingredientId: string,
  type: AlertType,
  close: boolean,
): Promise<void> {
  if (!close) return;
  await StockAlertModel.updateMany(
    { organizationId, ingredientId, type, status: AlertStatus.OPEN },
    { $set: { status: AlertStatus.RESOLVED, resolvedAt: new Date() } },
    { session },
  );
}

async function closeLotType(
  session: ClientSession | undefined,
  organizationId: string,
  ingredientId: string,
  lotId: string,
  type: AlertType,
  close: boolean,
): Promise<void> {
  if (!close) return;
  await StockAlertModel.updateMany(
    { organizationId, ingredientId, lotId, type, status: AlertStatus.OPEN },
    { $set: { status: AlertStatus.RESOLVED, resolvedAt: new Date() } },
    { session },
  );
}

async function loadIngredientNames(ids: string[], session?: ClientSession | null): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await IngredientModel.find({ _id: { $in: unique } }, { name: 1 }).session(session ?? null);
  return new Map(rows.map((r) => [String(r._id), r.name]));
}

function toView(a: StockAlert, names: Map<string, string>): AlertView {
  return {
    id: a._id,
    ingredientId: a.ingredientId,
    ingredientName: names.get(a.ingredientId) ?? '',
    type: a.type,
    message: a.message,
    status: a.status,
    lotId: a.lotId ?? null,
    createdAt: a.createdAt,
    resolvedAt: a.resolvedAt ?? null,
  };
}
