import type { NextRequest } from 'next/server';
import type { ClientSession } from 'mongoose';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { Errors } from '../lib/errors';
import type { Page } from '../lib/pagination';
import { plain } from '../lib/mongoose';
import { clientIp } from '../lib/request-info';
import { AuditAction } from '../lib/audit-actions';
import { recordAudit } from './audit';
import { withTransaction } from './transaction';
import { createMovement } from './movements';
import { LotStatus, StockLotModel, type StockLot } from '../models/stock-lot';
import { MovementType } from '../models/stock-movement';
import { IngredientModel } from '../models/ingredient';

export interface LotView {
  id: string;
  ingredientId: string;
  ingredientName: string;
  lotNumber: string;
  receivedQty: string;
  remainingQty: string;
  unitCost: string | null;
  receivedAt: Date | null;
  expiryDate: Date | null;
  status: LotStatus;
  createdAt: Date;
}

/**
 * Lots et receptions. Une reception cree le lot ET son mouvement d'entree dans
 * la meme transaction : on ne peut pas avoir de lot sans trace (ni de stock
 * fantome). Les peremptions sont lues ici pour les alertes et le tri FEFO.
 * Port fidele de backend/src/stock/lots.service.ts.
 */
export async function listLots(
  auth: OrganizationAuthContext,
  query: { page: number; pageSize: number; ingredientId?: string; status?: LotStatus; expiringSoon?: string },
): Promise<Page<LotView>> {
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (query.ingredientId) filter.ingredientId = query.ingredientId;
  if (query.status) filter.status = query.status;
  if (query.expiringSoon === 'true') {
    // Perime dans les 7 jours ou deja perime, mais encore en stock.
    const limit = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    filter.expiryDate = { $ne: null, $lte: limit };
    filter.status = LotStatus.ACTIVE;
  }

  const skip = (query.page - 1) * query.pageSize;
  // NULLS LAST sur la peremption (MongoDB trie les nulls en tete en ordre
  // croissant : on force leur place via un champ calcule), puis anciennete.
  const [result] = await StockLotModel.aggregate<{ items: StockLot[]; total: Array<{ n: number }> }>([
    { $match: filter },
    {
      $addFields: {
        _hasExpiry: { $cond: [{ $in: [{ $type: '$expiryDate' }, ['null', 'missing']] }, 0, 1] },
      },
    },
    { $sort: { _hasExpiry: 1, expiryDate: 1, createdAt: 1, _id: 1 } },
    {
      $facet: {
        items: [{ $skip: skip }, { $limit: query.pageSize }],
        total: [{ $count: 'n' }],
      },
    },
  ]);
  const rows = result?.items ?? [];
  const total = result?.total[0]?.n ?? 0;
  const names = await loadIngredientNames(rows);
  return {
    items: rows.map((l) => toView(l, names)),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

/** Reception : lot + mouvement d'entree atomiques. Reutilise le moteur des mouvements. */
export async function createLot(
  auth: OrganizationAuthContext,
  dto: {
    ingredientId: string;
    receivedQty: string;
    lotNumber?: string;
    unitCost?: string;
    receivedAt?: string;
    expiryDate?: string;
    idempotencyKey?: string;
  },
  req: NextRequest,
): Promise<LotView> {
  const movement = await createMovement(
    auth,
    {
      ingredientId: dto.ingredientId,
      type: MovementType.ENTRY,
      quantity: dto.receivedQty,
      lotNumber: dto.lotNumber,
      expiryDate: dto.expiryDate,
      unitCost: dto.unitCost,
      idempotencyKey: dto.idempotencyKey,
    },
    req,
  );
  if (!movement.lotId) throw Errors.notFound('Lot introuvable.');
  const lot = await StockLotModel.findById(movement.lotId);
  if (!lot) throw Errors.notFound('Lot introuvable.');
  const names = await loadIngredientNames([lot]);
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: AuditAction.STOCK_LOT_CREATED,
    target: { type: 'LOT', id: lot._id, label: `${lot.lotNumber} (${names.get(lot.ingredientId) ?? ''})` },
    details: { receivedQty: dto.receivedQty, unitCost: dto.unitCost ?? null },
    ip: clientIp(req),
  });
  return toView(lot, names);
}

/** Correction de metadonnees : la quantite ne se change pas ici, mais par mouvement. */
export async function updateLot(
  auth: OrganizationAuthContext,
  id: string,
  dto: { expiryDate?: string; unitCost?: string },
  req: NextRequest,
): Promise<LotView> {
  return withTransaction(async (session) => {
    const lot = await findInOrganization(session, auth, id);
    const patch: Record<string, unknown> = {};
    if (dto.expiryDate !== undefined) patch.expiryDate = new Date(dto.expiryDate);
    if (dto.unitCost !== undefined) patch.unitCost = dto.unitCost;
    if (Object.keys(patch).length > 0) {
      await StockLotModel.updateOne({ _id: lot._id }, { $set: patch }, { session });
      await recordAudit(
        {
          auth,
          organizationId: auth.organizationId,
          action: AuditAction.STOCK_LOT_CREATED,
          target: { type: 'LOT', id: lot._id, label: lot.lotNumber },
          details: { changes: dto },
          ip: clientIp(req),
        },
        session,
      );
    }
    const names = await loadIngredientNames([lot], session);
    return toView({ ...plain(lot), ...patch } as StockLot, names);
  });
}

async function findInOrganization(
  session: ClientSession | undefined,
  auth: OrganizationAuthContext,
  id: string,
): Promise<StockLot> {
  const found = await StockLotModel.findOne({ _id: id, organizationId: auth.organizationId }).session(session ?? null);
  if (!found) throw Errors.notFound('Lot introuvable.');
  return found;
}

async function loadIngredientNames(
  rows: StockLot[],
  session?: ClientSession | null,
): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((l) => l.ingredientId))];
  if (ids.length === 0) return new Map();
  const ings = await IngredientModel.find({ _id: { $in: ids } }, { name: 1 }).session(session ?? null);
  return new Map(ings.map((i) => [String(i._id), i.name]));
}

function toView(l: StockLot, names: Map<string, string>): LotView {
  return {
    id: l._id,
    ingredientId: l.ingredientId,
    ingredientName: names.get(l.ingredientId) ?? '',
    lotNumber: l.lotNumber,
    receivedQty: l.receivedQty,
    remainingQty: l.remainingQty,
    unitCost: l.unitCost ?? null,
    receivedAt: l.receivedAt ?? null,
    expiryDate: l.expiryDate ?? null,
    status: l.status,
    createdAt: l.createdAt,
  };
}
