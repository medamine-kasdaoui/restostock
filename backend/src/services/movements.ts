import type { NextRequest } from 'next/server';
import type { ClientSession } from 'mongoose';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import { Permission } from '../lib/permissions';
import type { Page } from '../lib/pagination';
import { clientIp } from '../lib/request-info';
import { AuditAction } from '../lib/audit-actions';
import { dec } from '../lib/decimal';
import { recordAudit } from './audit';
import { isDuplicateKey, withTransaction } from './transaction';
import {
  lockLot,
  refreshLotCache,
  requireIngredient,
  stockOf,
  usableLots,
} from './stock-calculator';
import { evaluateIngredients } from './alerts';
import { LotStatus, StockLotModel, type StockLot } from '../models/stock-lot';
import {
  MovementDirection,
  MovementSourceType,
  MovementType,
  StockMovementModel,
  type StockMovement,
} from '../models/stock-movement';
import { IngredientModel } from '../models/ingredient';

export interface MovementView {
  id: string;
  ingredientId: string;
  ingredientName: string;
  lotId: string | null;
  lotNumber: string | null;
  type: MovementType;
  direction: MovementDirection | null;
  quantity: string;
  reason: string | null;
  sourceType: MovementSourceType;
  createdBy: string;
  createdAt: Date;
}

/**
 * Journal des mouvements de stock (Etape 4) :
 * - stock = somme signee des mouvements valides, recalculee a chaque fois ;
 * - sorties FEFO : le lot le plus proche de la peremption part en premier ;
 * - idempotence : la meme cle rejouee repond sans creer de doublon ;
 * - jamais de suppression : une correction reference le mouvement corrige.
 * Port fidele de backend/src/stock/movements.service.ts.
 */
export async function listMovements(
  auth: OrganizationAuthContext,
  query: { page: number; pageSize: number; ingredientId?: string; type?: MovementType },
): Promise<Page<MovementView>> {
  // Les anciennes lignes de Production archivées dans cette collection n'ont pas le schéma du journal Stock.
  const filter: Record<string, unknown> = { organizationId: auth.organizationId, ingredientId: { $exists: true } };
  if (query.ingredientId) filter.ingredientId = query.ingredientId;
  if (query.type) filter.type = query.type;

  const skip = (query.page - 1) * query.pageSize;
  const [rows, total] = await Promise.all([
    StockMovementModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(query.pageSize),
    StockMovementModel.countDocuments(filter),
  ]);
  const names = await loadNames(rows);
  return {
    items: rows.map((m) => toView(m, names)),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function createMovement(
  auth: OrganizationAuthContext,
  dto: {
    ingredientId: string;
    type: MovementType;
    quantity: string;
    reason?: string;
    direction?: MovementDirection;
    lotId?: string;
    lotNumber?: string;
    expiryDate?: string;
    unitCost?: string;
    idempotencyKey?: string;
  },
  req: NextRequest,
): Promise<MovementView> {
  assertShape(dto);
  // Une ENTREE modifie le niveau de stock gere par le module 2 : droit plus
  // exigeant que la simple adjustment. Verifie ici car un seul endpoint sert
  // tous les types (le garde impose stock.adjust, le minimum commun).
  if (dto.type === MovementType.ENTRY && !auth.permissions.includes(Permission.STOCK_MANAGE)) {
    throw Errors.forbidden('L’enregistrement d’une entrée nécessite le droit de gérer le stock.');
  }
  // Idempotence : rejouer la meme cle repond avec le mouvement deja cree.
  if (dto.idempotencyKey) {
    const existing = await StockMovementModel.findOne({
      organizationId: auth.organizationId,
      idempotencyKey: dto.idempotencyKey,
    });
    if (existing) return toViewWithNames(existing);
  }
  try {
    return await withTransaction(async (session) => {
      const ingredient = await requireIngredient(session, auth.organizationId, dto.ingredientId);
      let movement: StockMovement;
      if (dto.type === MovementType.ENTRY) {
        movement = await recordEntry(session, auth, dto, ingredient._id);
      } else if (dto.type === MovementType.CORRECTION) {
        movement = await recordCorrection(session, auth, dto, ingredient._id);
      } else {
        movement = await recordConsumption(session, auth, dto, ingredient._id);
      }
      await recordAudit(
        {
          auth,
          organizationId: auth.organizationId,
          action: dto.type === MovementType.CORRECTION ? AuditAction.STOCK_CORRECTED : AuditAction.STOCK_MOVEMENT_RECORDED,
          target: { type: 'MOVEMENT', id: movement._id, label: `${ingredient.name} ${dto.quantity}` },
          details: { type: dto.type, quantity: dto.quantity, reason: dto.reason ?? null },
          ip: clientIp(req),
        },
        session,
      );
      // Re-evalue les alertes (seuil, peremption) dans la meme transaction.
      await evaluateIngredients(session, auth.organizationId, [ingredient._id]);
      return toViewWithNames(movement, session, ingredient.name);
    });
  } catch (e) {
    // Course entre deux requetes identiques : la cle unique (index partiel) a
    // gagne, on repond sans erreur — l'equivalent de l'ancien ER_DUP_ENTRY.
    if (dto.idempotencyKey && isDuplicateKey(e)) {
      const existing = await StockMovementModel.findOne({
        organizationId: auth.organizationId,
        idempotencyKey: dto.idempotencyKey,
      });
      if (existing) return toViewWithNames(existing);
    }
    throw e;
  }
}

/** Entree : cree ou remplit un lot et ajoute la quantite au stock. */
async function recordEntry(
  session: ClientSession,
  auth: OrganizationAuthContext,
  dto: {
    quantity: string;
    lotId?: string;
    lotNumber?: string;
    expiryDate?: string;
    unitCost?: string;
    reason?: string;
    idempotencyKey?: string;
  },
  ingredientId: string,
): Promise<StockMovement> {
  let lot: StockLot;
  if (dto.lotId) {
    lot = await lockLot(session, auth.organizationId, dto.lotId);
    if (lot.ingredientId !== ingredientId) throw Errors.notFound('Lot introuvable.');
    // Ecriture conditionnelle dans la transaction : concurrentes serialisees
    // par le conflit d'ecriture MongoDB (rejoue par withTransaction).
    const receivedQty = dec(Number(lot.receivedQty) + Number(dto.quantity));
    await StockLotModel.updateOne(
      { _id: lot._id, organizationId: auth.organizationId },
      { $set: { receivedQty, status: LotStatus.ACTIVE } },
      { session },
    );
    lot.receivedQty = receivedQty;
    lot.status = LotStatus.ACTIVE;
  } else {
    lot = (
      await StockLotModel.create(
        [
          {
            organizationId: auth.organizationId,
            ingredientId,
            lotNumber: dto.lotNumber?.trim() || autoLotNumber(),
            receivedQty: dto.quantity,
            remainingQty: dto.quantity,
            unitCost: dto.unitCost ?? null,
            receivedAt: new Date(),
            expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
            status: LotStatus.ACTIVE,
          },
        ],
        { session },
      )
    )[0];
  }
  const movement = (
    await StockMovementModel.create(
      [
        {
          organizationId: auth.organizationId,
          ingredientId,
          lotId: lot._id,
          type: MovementType.ENTRY,
          quantity: dto.quantity,
          direction: null,
          reason: dto.reason ?? null,
          sourceType: MovementSourceType.MANUAL,
          sourceId: null,
          idempotencyKey: dto.idempotencyKey ?? null,
          createdBy: auth.userId,
        },
      ],
      { session },
    )
  )[0];
  return movement;
}

/** Sortie/perte : lot explicite ou allocation FEFO sur les lots utilisables. */
async function recordConsumption(
  session: ClientSession,
  auth: OrganizationAuthContext,
  dto: {
    ingredientId: string;
    type: MovementType;
    quantity: string;
    reason?: string;
    lotId?: string;
    idempotencyKey?: string;
  },
  ingredientId: string,
): Promise<StockMovement> {
  const stock = await stockOf(session, auth.organizationId, ingredientId);
  const wanted = Number(dto.quantity);
  if (wanted > stock) {
    throw Errors.conflict(
      'INSUFFICIENT_STOCK',
      `Stock insuffisant : ${dec(stock)} disponible(s), ${dto.quantity} demandé(s).`,
    );
  }
  if (dto.lotId) {
    const lot = await lockLot(session, auth.organizationId, dto.lotId);
    if (lot.ingredientId !== ingredientId) throw Errors.notFound('Lot introuvable.');
    if (Number(lot.remainingQty) < wanted) {
      throw Errors.conflict(
        'INSUFFICIENT_LOT_STOCK',
        `Quantité restante insuffisante sur ce lot : ${lot.remainingQty} disponible(s).`,
      );
    }
    const movement = await saveConsumption(session, auth, dto, ingredientId, lot._id);
    await refreshLotCache(session, lot);
    return movement;
  }
  // FEFO : on puise dans les lots du plus proche de la peremption au plus lointain.
  const lots = await usableLots(session, auth.organizationId, ingredientId);
  let left = wanted;
  let last: StockMovement | null = null;
  for (const lot of lots) {
    if (left <= 0) break;
    const take = Math.min(left, Number(lot.remainingQty));
    last = await saveConsumption(session, auth, dto, ingredientId, lot._id, dec(take));
    await refreshLotCache(session, lot);
    left -= take;
  }
  if (!last) throw Errors.conflict('NO_USABLE_LOT', 'Aucun lot utilisable pour cet ingrédient.');
  return last;
}

async function saveConsumption(
  session: ClientSession,
  auth: OrganizationAuthContext,
  dto: { type: MovementType; quantity: string; reason?: string; idempotencyKey?: string },
  ingredientId: string,
  lotId: string,
  quantityOverride?: string,
): Promise<StockMovement> {
  const [movement] = await StockMovementModel.create(
    [
      {
        organizationId: auth.organizationId,
        ingredientId,
        lotId,
        type: dto.type,
        quantity: quantityOverride ?? dto.quantity,
        direction: null,
        reason: dto.reason ?? null,
        sourceType: MovementSourceType.MANUAL,
        sourceId: null,
        idempotencyKey: dto.idempotencyKey ?? null,
        createdBy: auth.userId,
      },
    ],
    { session },
  );
  return movement;
}

/** Correction : ajuste le stock dans un sens ou l'autre, sans toucher au passe. */
async function recordCorrection(
  session: ClientSession,
  auth: OrganizationAuthContext,
  dto: { quantity: string; reason?: string; direction?: MovementDirection; lotId?: string; idempotencyKey?: string },
  ingredientId: string,
): Promise<StockMovement> {
  if (!dto.reason) {
    throw new AppError(400, 'REASON_REQUIRED', 'La saisie d’un motif est obligatoire pour une correction.', {
      reason: 'Le motif est obligatoire pour une correction.',
    });
  }
  const [movement] = await StockMovementModel.create(
    [
      {
        organizationId: auth.organizationId,
        ingredientId,
        lotId: dto.lotId ?? null,
        type: MovementType.CORRECTION,
        quantity: dto.quantity,
        direction: dto.direction ?? MovementDirection.DECREASE,
        reason: dto.reason,
        sourceType: MovementSourceType.MANUAL,
        sourceId: null,
        idempotencyKey: dto.idempotencyKey ?? null,
        createdBy: auth.userId,
      },
    ],
    { session },
  );
  if (dto.lotId) {
    const lot = await lockLot(session, auth.organizationId, dto.lotId);
    await refreshLotCache(session, lot);
  }
  return movement;
}

/** Regles de forme verifiees avant toute transaction (messages clairs). */
function assertShape(dto: { type: MovementType; reason?: string; direction?: MovementDirection }): void {
  if (dto.type === MovementType.LOSS && !dto.reason) {
    throw new AppError(400, 'REASON_REQUIRED', 'La saisie d’un motif est obligatoire pour une perte.', {
      reason: 'Le motif est obligatoire pour une perte.',
    });
  }
  if (dto.type === MovementType.CORRECTION) {
    if (!dto.reason) {
      throw new AppError(400, 'REASON_REQUIRED', 'La saisie d’un motif est obligatoire pour une correction.', {
        reason: 'Le motif est obligatoire pour une correction.',
      });
    }
    if (!dto.direction) {
      throw new AppError(400, 'DIRECTION_REQUIRED', 'Le sens de la correction (hausse/baisse) est requis.', {
        direction: 'Indiquez si le stock augmente ou diminue.',
      });
    }
  } else if (dto.direction) {
    throw new AppError(400, 'DIRECTION_NOT_ALLOWED', 'Le sens de correction n’est pas autorisé pour ce type de mouvement.', {
      direction: 'Le sens n’est utile que pour une correction.',
    });
  }
}

/**
 * Charge les noms d'ingredients et numeros de lot de la page (deux requetes,
 * pas de jointure). Passez le `session` pour lire dans la transaction en cours
 * (les lots non encore valides doivent y etre visibles).
 */
async function loadNames(
  rows: StockMovement[],
  session?: ClientSession | null,
): Promise<{ ingredientNames: Map<string, string>; lotNames: Map<string, string> }> {
  const ingredientNames = new Map<string, string>();
  const lotNames = new Map<string, string>();
  if (rows.length === 0) return { ingredientNames, lotNames };
  const ingredientIds = [...new Set(rows.map((m) => m.ingredientId))];
  const lotIds = [...new Set(rows.map((m) => m.lotId).filter((x): x is string => x !== null))];
  const [ingredients, lots] = await Promise.all([
    IngredientModel.find({ _id: { $in: ingredientIds } }, { name: 1 }).session(session ?? null),
    lotIds.length
      ? StockLotModel.find({ _id: { $in: lotIds } }, { lotNumber: 1 }).session(session ?? null)
      : Promise.resolve([]),
  ]);
  for (const i of ingredients) ingredientNames.set(String(i._id), i.name);
  for (const l of lots) lotNames.set(String(l._id), l.lotNumber);
  return { ingredientNames, lotNames };
}

function toView(
  m: StockMovement,
  names?: { ingredientNames: Map<string, string>; lotNames: Map<string, string> },
): MovementView {
  return {
    id: m._id,
    ingredientId: m.ingredientId,
    ingredientName: names?.ingredientNames.get(m.ingredientId) ?? '',
    lotId: m.lotId ?? null,
    lotNumber: m.lotId ? names?.lotNames.get(m.lotId) ?? null : null,
    type: m.type,
    direction: m.direction ?? null,
    quantity: m.quantity,
    reason: m.reason ?? null,
    sourceType: m.sourceType,
    createdBy: m.createdBy,
    createdAt: m.createdAt,
  };
}

async function toViewWithNames(
  m: StockMovement,
  session?: ClientSession | null,
  knownIngredientName?: string,
): Promise<MovementView> {
  const names = await loadNames([m], session);
  if (knownIngredientName) names.ingredientNames.set(m.ingredientId, knownIngredientName);
  return toView(m, names);
}

/** Numero de lot auto-genere quand le bon de livraison n'en indique pas. */
export function autoLotNumber(): string {
  return `AUTO-${Date.now().toString(36).toUpperCase()}`;
}
