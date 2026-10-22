import type { NextRequest } from 'next/server';
import type { ClientSession } from 'mongoose';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import type { Page } from '../lib/pagination';
import { clientIp } from '../lib/request-info';
import { AuditAction } from '../lib/audit-actions';
import { dec } from '../lib/decimal';
import { recordAudit } from './audit';
import { isDuplicateKey, withTransaction } from './transaction';
import { stocksByOrganization } from './stock-calculator';
import { evaluateIngredients } from './alerts';
import { InventoryModel, InventoryStatus, type Inventory } from '../models/inventory';
import { InventoryLineModel, type InventoryLine } from '../models/inventory-line';
import { IngredientModel } from '../models/ingredient';
import { MovementDirection, MovementSourceType, MovementType, StockMovementModel } from '../models/stock-movement';

export interface InventoryLineView {
  ingredientId: string;
  ingredientName: string;
  baseUnit: string;
  theoreticalQty: string;
  countedQty: string | null;
  difference: string | null;
  reason: string | null;
}

export interface InventoryView {
  id: string;
  label: string | null;
  status: InventoryStatus;
  createdBy: string;
  validatedBy: string | null;
  createdAt: Date;
  validatedAt: Date | null;
  linesCount: number;
  countedCount: number;
  discrepanciesCount: number;
}

/**
 * Inventaire physique. Le stock theorique est FIGE a la creation de chaque
 * ligne : valider plus tard reste reproductible meme si le stock a bouge entre
 * temps. La validation transforme chaque ecart motive en mouvement CORRECTION
 * (jamais en suppression), avec la source INVENTORY tracee.
 * Port fidele de backend/src/stock/inventories.service.ts.
 */
export async function listInventories(
  auth: OrganizationAuthContext,
  query: { page: number; pageSize: number },
): Promise<Page<InventoryView>> {
  const filter = { organizationId: auth.organizationId };
  const skip = (query.page - 1) * query.pageSize;
  const [rows, total] = await Promise.all([
    InventoryModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(query.pageSize),
    InventoryModel.countDocuments(filter),
  ]);
  const items = await Promise.all(rows.map((inv) => toView(inv)));
  return { items, total, page: query.page, pageSize: query.pageSize };
}

export async function getInventory(
  auth: OrganizationAuthContext,
  id: string,
): Promise<InventoryView & { lines: InventoryLineView[] }> {
  return withTransaction(async (session) => {
    const inventory = await findInOrganization(session, auth, id);
    const lines = await InventoryLineModel.find({ inventoryId: inventory._id }).sort({ createdAt: 1 }).session(session);
    const ingredients = await loadIngredients(lines, session);
    return {
      ...(await toView(inventory)),
      lines: lines.map((l) => toLineView(l, ingredients)),
    };
  });
}

/**
 * Ouvre un inventaire : une seule IN_PROGRESS a la fois (index partiel unique
 * par restaurant : deux comptages simultanes ne s'empilent pas, E11000 gere).
 */
export async function createInventory(
  auth: OrganizationAuthContext,
  dto: { label?: string },
  req: NextRequest,
): Promise<InventoryView> {
  return withTransaction(async (session) => {
    const open = await InventoryModel.findOne({
      organizationId: auth.organizationId,
      status: InventoryStatus.IN_PROGRESS,
    }).session(session);
    if (open) {
      throw Errors.conflict(
        'INVENTORY_IN_PROGRESS',
        'Un inventaire est déjà en cours. Validez-le ou annulez-le avant d’en ouvrir un autre.',
      );
    }

    let inventory: Inventory;
    try {
      inventory = await InventoryModel.create(
        [
          {
            organizationId: auth.organizationId,
            status: InventoryStatus.IN_PROGRESS,
            label: dto.label?.trim() || null,
            createdBy: auth.userId,
            validatedBy: null,
            validatedAt: null,
          },
        ],
        { session },
      ).then((r) => r[0]);
    } catch (e) {
      // Course avec un autre ouverture simultanee : l'index unique partiel a gagne.
      if (isDuplicateKey(e)) {
        throw Errors.conflict(
          'INVENTORY_IN_PROGRESS',
          'Un inventaire est déjà en cours. Validez-le ou annulez-le avant d’en ouvrir un autre.',
        );
      }
      throw e;
    }

    // Snapshot : TOUS les ingredients actifs, avec le stock recalcule a l'instant.
    // countedQty/difference restent null : la ligne n'est pas encore comptee.
    const ingredients = await IngredientModel.find({ organizationId: auth.organizationId, active: true })
      .sort({ name: 1 })
      .session(session);
    const stocks = await stocksByOrganization(session, auth.organizationId);
    if (ingredients.length > 0) {
      // ordered: obligatoire : avec session + plusieurs documents, Mongoose
      // refuse create() sans cet option (l'insertion sequentielle dans la
      // transaction est de toute facon le seul comportement acceptable).
      await InventoryLineModel.create(
        ingredients.map((i) => ({
          organizationId: auth.organizationId,
          inventoryId: inventory._id,
          ingredientId: i._id,
          theoreticalQty: dec(stocks.get(i._id) ?? 0),
          countedQty: null,
          difference: null,
          reason: null,
        })),
        { session, ordered: true },
      );
    }
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.INVENTORY_STARTED,
        target: { type: 'INVENTORY', id: inventory._id, label: inventory.label },
        details: { lines: ingredients.length },
        ip: clientIp(req),
      },
      session,
    );
    return toView(inventory, session);
  });
}

/** Enregistre (ou re-enregistre) les compteurs saisis. Ecart calcule ici. */
export async function saveInventoryLines(
  auth: OrganizationAuthContext,
  id: string,
  lines: Array<{ ingredientId: string; countedQty: string; reason?: string }>,
): Promise<InventoryView & { lines: InventoryLineView[] }> {
  return withTransaction(async (session) => {
    const inventory = await findOpen(session, auth, id);
    const ingredientIds = [...new Set(lines.map((l) => l.ingredientId))];
    const ingredients = await IngredientModel.find({ _id: { $in: ingredientIds }, organizationId: auth.organizationId }).session(
      session,
    );
    const byId = new Map(ingredients.map((i) => [i._id, i]));

    const existing = await InventoryLineModel.find({ inventoryId: inventory._id }).session(session);
    const byIngredient = new Map(existing.map((l) => [l.ingredientId, l]));

    for (const dto of lines) {
      const ingredient = byId.get(dto.ingredientId);
      if (!ingredient) throw Errors.notFound('Ingrédient introuvable.');
      const line = byIngredient.get(dto.ingredientId);
      if (!line) {
        throw Errors.conflict('LINE_UNKNOWN', `L’ingrédient « ${ingredient.name} » ne fait pas partie de cet inventaire.`);
      }
      const theoretical = Number(line.theoreticalQty);
      const counted = Number(dto.countedQty);
      await InventoryLineModel.updateOne(
        { _id: line._id },
        {
          $set: {
            countedQty: dec(counted),
            difference: dec(counted - theoretical),
            reason: dto.reason?.trim() || null,
          },
        },
        { session },
      );
    }
    const all = await InventoryLineModel.find({ inventoryId: inventory._id }).session(session);
    const ingData = await loadIngredients(all, session);
    return { ...(await toView(inventory, session)), lines: all.map((l) => toLineView(l, ingData)) };
  });
}

/**
 * Validation : chaque ecart non nul DOIT porter un motif ; chaque ecart
 * devient un mouvement CORRECTION trace (source INVENTORY). Aucun stock n'est
 * ecrit directement — tout passe par le journal.
 */
export async function validateInventory(
  auth: OrganizationAuthContext,
  id: string,
  req: NextRequest,
): Promise<InventoryView> {
  return withTransaction(async (session) => {
    const inventory = await findOpen(session, auth, id);
    const lines = await InventoryLineModel.find({ inventoryId: inventory._id }).session(session);
    if (lines.length === 0) throw Errors.conflict('NO_LINES', 'Cet inventaire ne contient aucune ligne.');

    // Toutes les lignes doivent avoir ete comptees avant une validation.
    const uncounted = lines.filter((l) => l.countedQty === null);
    if (uncounted.length > 0) {
      throw Errors.conflict(
        'LINES_UNCOUNTED',
        `${uncounted.length} ligne(s) restent à compter. Saisissez tous les compteurs avant de valider.`,
      );
    }

    const unexplained = lines.filter((l) => Number(l.difference) !== 0 && !l.reason);
    if (unexplained.length > 0) {
      const ingredients = await loadIngredients(unexplained, session);
      const labels = unexplained
        .slice(0, 5)
        .map((l) => ingredients.get(l.ingredientId)?.name ?? l.ingredientId)
        .join(', ');
      throw new AppError(
        400,
        'REASON_REQUIRED',
        `Un motif est requis pour chaque écart (${labels}${unexplained.length > 5 ? ', …' : ''}).`,
        { lines: 'Renseignez un motif pour chaque ligne en écart avant la validation.' },
      );
    }

    // Passage atomique IN_PROGRESS -> VALIDATED : si une autre requete a deja
    // valide (ou annule) entre-temps, matchedCount vaut 0 (double-validation
    // concurrente refusee, meme effet que l'ancien verrou pessimiste).
    const flipped = await InventoryModel.updateOne(
      { _id: inventory._id, organizationId: auth.organizationId, status: InventoryStatus.IN_PROGRESS },
      {
        $set: {
          status: InventoryStatus.VALIDATED,
          validatedBy: auth.userId,
          validatedAt: new Date(),
        },
      },
      { session },
    );
    if (flipped.matchedCount === 0) {
      throw Errors.conflict('ALREADY_PROCESSED', 'Cet inventaire a déjà été traité.');
    }

    let corrections = 0;
    for (const line of lines) {
      const diff = Number(line.difference ?? 0);
      if (diff === 0) continue;
      await StockMovementModel.create(
        [
          {
            organizationId: auth.organizationId,
            ingredientId: line.ingredientId,
            lotId: null,
            type: MovementType.CORRECTION,
            quantity: dec(Math.abs(diff)),
            direction: diff > 0 ? MovementDirection.INCREASE : MovementDirection.DECREASE,
            reason: line.reason ?? 'Correction d’inventaire',
            sourceType: MovementSourceType.INVENTORY,
            sourceId: inventory._id,
            idempotencyKey: null,
            createdBy: auth.userId,
          },
        ],
        { session },
      );
      corrections += 1;
    }

    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.INVENTORY_VALIDATED,
        target: { type: 'INVENTORY', id: inventory._id, label: inventory.label },
        details: { corrections, lines: lines.length },
        ip: clientIp(req),
      },
      session,
    );
    // Les corrections ont change le stock : re-evalue les alertes impactees.
    await evaluateIngredients(
      session,
      auth.organizationId,
      lines.filter((l) => Number(l.difference ?? 0) !== 0).map((l) => l.ingredientId),
    );
    inventory.status = InventoryStatus.VALIDATED;
    inventory.validatedBy = auth.userId;
    inventory.validatedAt = new Date();
    return toView(inventory, session);
  });
}

export async function cancelInventory(
  auth: OrganizationAuthContext,
  id: string,
  req: NextRequest,
): Promise<InventoryView> {
  return withTransaction(async (session) => {
    const inventory = await findOpen(session, auth, id);
    // Conditionnel : annulation concurrente geree sans double ecriture.
    const flipped = await InventoryModel.updateOne(
      { _id: inventory._id, status: InventoryStatus.IN_PROGRESS },
      { $set: { status: InventoryStatus.CANCELLED } },
      { session },
    );
    if (flipped.matchedCount === 0) {
      throw Errors.conflict('ALREADY_PROCESSED', 'Cet inventaire a déjà été traité.');
    }
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.INVENTORY_CANCELLED,
        target: { type: 'INVENTORY', id: inventory._id, label: inventory.label },
        ip: clientIp(req),
      },
      session,
    );
    inventory.status = InventoryStatus.CANCELLED;
    return toView(inventory, session);
  });
}

async function findInOrganization(
  session: ClientSession | undefined,
  auth: OrganizationAuthContext,
  id: string,
): Promise<Inventory> {
  const found = await InventoryModel.findOne({ _id: id, organizationId: auth.organizationId }).session(session ?? null);
  if (!found) throw Errors.notFound('Inventaire introuvable.');
  return found;
}

async function findOpen(
  session: ClientSession | undefined,
  auth: OrganizationAuthContext,
  id: string,
): Promise<Inventory> {
  const inventory = await findInOrganization(session, auth, id);
  if (inventory.status !== InventoryStatus.IN_PROGRESS) {
    throw Errors.conflict('NOT_IN_PROGRESS', 'Seul un inventaire en cours peut être modifié.');
  }
  return inventory;
}

async function toView(inv: Inventory, session?: ClientSession | null): Promise<InventoryView> {
  const filter = { inventoryId: inv._id };
  const [linesCount, countedCount, discrepanciesCount] = await Promise.all([
    InventoryLineModel.countDocuments(filter).session(session ?? null),
    InventoryLineModel.countDocuments({ ...filter, countedQty: { $ne: null } }).session(session ?? null),
    // difference non nulle : compare en numerique ($expr), les valeurs sont des chaines.
    InventoryLineModel.countDocuments({ ...filter, $expr: { $ne: [{ $toDouble: '$difference' }, 0] } }).session(
      session ?? null,
    ),
  ]);
  return {
    id: inv._id,
    label: inv.label ?? null,
    status: inv.status,
    createdBy: inv.createdBy,
    validatedBy: inv.validatedBy ?? null,
    createdAt: inv.createdAt,
    validatedAt: inv.validatedAt ?? null,
    linesCount,
    countedCount,
    discrepanciesCount,
  };
}

/** Charge nom + unite de base des ingredients rattaches aux lignes (une requete). */
async function loadIngredients(
  rows: Array<{ ingredientId: string }>,
  session?: ClientSession | null,
): Promise<Map<string, { name: string; baseUnit: string }>> {
  const ids = [...new Set(rows.map((r) => r.ingredientId))];
  if (ids.length === 0) return new Map();
  const ings = await IngredientModel.find({ _id: { $in: ids } }, { name: 1, baseUnit: 1 }).session(session ?? null);
  return new Map(ings.map((i) => [String(i._id), { name: i.name, baseUnit: i.baseUnit }]));
}

function toLineView(
  l: InventoryLine,
  ingredients: Map<string, { name: string; baseUnit: string }>,
): InventoryLineView {
  const ing = ingredients.get(l.ingredientId);
  return {
    ingredientId: l.ingredientId,
    ingredientName: ing?.name ?? '',
    baseUnit: ing?.baseUnit ?? '',
    theoreticalQty: l.theoreticalQty,
    countedQty: l.countedQty ?? null,
    difference: l.difference ?? null,
    reason: l.reason ?? null,
  };
}
