import type { NextRequest } from 'next/server';
import type { ClientSession } from 'mongoose';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { Errors } from '../lib/errors';
import type { Page } from '../lib/pagination';
import { plain } from '../lib/mongoose';
import { clientIp } from '../lib/request-info';
import { AuditAction } from '../lib/audit-actions';
import { dec } from '../lib/decimal';
import { BaseUnit } from '../lib/units';
import { escapeRegex, recordAudit } from './audit';
import { isDuplicateKey, withTransaction } from './transaction';
import { stockOf, stocksByOrganization } from './stock-calculator';
import { CategoryModel } from '../models/category';
import { IngredientModel, type Ingredient } from '../models/ingredient';
import { LotStatus, StockLotModel } from '../models/stock-lot';
import { StockMovementModel } from '../models/stock-movement';

/** Vue ingredient envoyee au frontend : identite + stock recalcule. */
export interface IngredientView {
  id: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  baseUnit: string;
  minStock: string;
  expiryWarningDays: number;
  location: string | null;
  active: boolean;
  stock: string;
  belowMinStock: boolean;
  lotsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/** Lot resume affiche sur la fiche d'un ingredient. */
export interface IngredientLotView {
  id: string;
  lotNumber: string;
  receivedQty: string;
  remainingQty: string;
  unitCost: string | null;
  receivedAt: Date | null;
  expiryDate: Date | null;
  status: string;
}

export async function listIngredients(
  auth: OrganizationAuthContext,
  query: { page: number; pageSize: number; search?: string; categoryId?: string; active?: string; lowStock?: string },
): Promise<Page<IngredientView>> {
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (query.search) filter.name = new RegExp(escapeRegex(query.search), 'i');
  if (query.categoryId) filter.categoryId = query.categoryId;
  if (query.active === 'true') filter.active = true;
  if (query.active === 'false') filter.active = false;

  const skip = (query.page - 1) * query.pageSize;
  const [rows, total] = await Promise.all([
    IngredientModel.find(filter).sort({ name: 1 }).skip(skip).limit(query.pageSize),
    IngredientModel.countDocuments(filter),
  ]);

  // Stock recalcule en une passe pour toute la page.
  const stocks = await stocksByOrganization(undefined, auth.organizationId);
  const [categories, lotsCounts] = await Promise.all([
    loadCategories(rows),
    loadLotsCounts(rows.map((i) => i._id)),
  ]);
  const items = rows.map((i) =>
    toView(i, stocks.get(i._id) ?? 0, lotsCounts.get(i._id) ?? 0, categories.get(i.categoryId ?? '') ?? null),
  );
  let filtered = items;
  if (query.lowStock === 'true') filtered = items.filter((i) => i.belowMinStock);
  return {
    items: filtered,
    total: query.lowStock === 'true' ? filtered.length : total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function getIngredient(
  auth: OrganizationAuthContext,
  id: string,
): Promise<IngredientView & { lots: IngredientLotView[] }> {
  const ingredient = await findInOrganization(undefined, auth, id);
  const stock = await stockOf(undefined, auth.organizationId, id);
  const [lots, categories] = await Promise.all([
    StockLotModel.find({ organizationId: auth.organizationId, ingredientId: id }).sort({
      expiryDate: 1,
      createdAt: 1,
    }),
    loadCategories([ingredient]),
  ]);
  return {
    ...toView(ingredient, stock, lots.length, categories.get(ingredient.categoryId ?? '') ?? null),
    lots: lots.map((l) => ({
      id: l._id,
      lotNumber: l.lotNumber,
      receivedQty: l.receivedQty,
      remainingQty: l.remainingQty,
      unitCost: l.unitCost ?? null,
      receivedAt: l.receivedAt ?? null,
      expiryDate: l.expiryDate ?? null,
      status: l.status,
    })),
  };
}

export async function createIngredient(
  auth: OrganizationAuthContext,
  dto: {
    name: string;
    categoryId?: string;
    baseUnit: string;
    minStock?: string;
    expiryWarningDays?: number;
    location?: string;
  },
  req: NextRequest,
): Promise<IngredientView> {
  return withTransaction(async (session) => {
    await assertNameFree(session, auth, dto.name);
    if (dto.categoryId) await assertCategoryInOrg(session, auth, dto.categoryId);
    let ingredient: Ingredient;
    try {
      ingredient = await IngredientModel.create(
        [
          {
            organizationId: auth.organizationId,
            name: dto.name,
            categoryId: dto.categoryId ?? null,
            baseUnit: dto.baseUnit as BaseUnit,
            minStock: dec(Number(dto.minStock ?? '0')),
            expiryWarningDays: dto.expiryWarningDays ?? 7,
            location: dto.location ?? null,
            active: true,
          },
        ],
        { session },
      ).then((r) => r[0]);
    } catch (e) {
      // Course avec une creation simultanee (index unique org+nom).
      if (isDuplicateKey(e)) {
        throw Errors.conflict('INGREDIENT_EXISTS', `Un ingrédient nommé « ${dto.name} » existe déjà.`);
      }
      throw e;
    }
    await recordAudit(
      {
        auth,
        organizationId: auth.organizationId,
        action: AuditAction.STOCK_INGREDIENT_CREATED,
        target: { type: 'INGREDIENT', id: ingredient._id, label: ingredient.name },
        ip: clientIp(req),
      },
      session,
    );
    return toView(ingredient, 0, 0, dto.categoryId ? await categoryName(session, dto.categoryId) : null);
  });
}

export async function updateIngredient(
  auth: OrganizationAuthContext,
  id: string,
  dto: {
    name?: string;
    categoryId?: string | null;
    baseUnit?: string;
    minStock?: string;
    expiryWarningDays?: number;
    location?: string | null;
    active?: boolean;
  },
  req: NextRequest,
): Promise<IngredientView> {
  return withTransaction(async (session) => {
    const ingredient = await findInOrganization(session, auth, id);
    if (dto.name && dto.name !== ingredient.name) await assertNameFree(session, auth, dto.name);
    if (dto.categoryId) await assertCategoryInOrg(session, auth, dto.categoryId);
    // Changer l'unite de base invaliderait toutes les quantites passees.
    if (dto.baseUnit && dto.baseUnit !== ingredient.baseUnit) {
      const movements = await StockMovementModel.countDocuments({ ingredientId: ingredient._id }).session(session);
      if (movements > 0) {
        throw Errors.conflict(
          'BASE_UNIT_LOCKED',
          'Impossible de changer l’unité de base : des mouvements de stock existent déjà pour cet ingrédient.',
        );
      }
    }
    const patch: Record<string, unknown> = {};
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.categoryId !== undefined) patch.categoryId = dto.categoryId;
    if (dto.baseUnit !== undefined) patch.baseUnit = dto.baseUnit;
    if (dto.minStock !== undefined) patch.minStock = dec(Number(dto.minStock));
    if (dto.expiryWarningDays !== undefined) patch.expiryWarningDays = dto.expiryWarningDays;
    if (dto.location !== undefined) patch.location = dto.location;
    if (dto.active !== undefined) patch.active = dto.active;
    if (Object.keys(patch).length > 0) {
      await IngredientModel.updateOne({ _id: ingredient._id }, { $set: patch }, { session });
      await recordAudit(
        {
          auth,
          organizationId: auth.organizationId,
          action: AuditAction.STOCK_INGREDIENT_UPDATED,
          target: { type: 'INGREDIENT', id: ingredient._id, label: (patch.name as string) ?? ingredient.name },
          details: { changes: dto },
          ip: clientIp(req),
        },
        session,
      );
    }
    const updated = { ...plain(ingredient), ...patch } as Ingredient;
    const stock = await stockOf(session, auth.organizationId, ingredient._id);
    const [lotsCount, categoryNm] = await Promise.all([
      lotsCountOf(ingredient._id, session),
      updated.categoryId ? categoryName(session, updated.categoryId) : Promise.resolve(null),
    ]);
    return toView(updated, stock, lotsCount, categoryNm);
  });
}

async function assertNameFree(
  session: ClientSession | undefined,
  auth: OrganizationAuthContext,
  name: string,
): Promise<void> {
  const clash = await IngredientModel.findOne({ organizationId: auth.organizationId, name }).session(session ?? null);
  if (clash) throw Errors.conflict('INGREDIENT_EXISTS', `Un ingrédient nommé « ${name} » existe déjà.`);
}

async function assertCategoryInOrg(
  session: ClientSession | undefined,
  auth: OrganizationAuthContext,
  categoryId: string,
): Promise<void> {
  const category = await CategoryModel.findOne({ _id: categoryId, organizationId: auth.organizationId }).session(
    session ?? null,
  );
  if (!category) throw Errors.notFound('Catégorie introuvable.');
}

async function findInOrganization(
  session: ClientSession | undefined,
  auth: OrganizationAuthContext,
  id: string,
): Promise<Ingredient> {
  const found = await IngredientModel.findOne({ _id: id, organizationId: auth.organizationId }).session(session ?? null);
  if (!found) throw Errors.notFound('Ingrédient introuvable.');
  return found;
}

async function lotsCountOf(ingredientId: string, session?: ClientSession | null): Promise<number> {
  return StockLotModel.countDocuments({ ingredientId, status: LotStatus.ACTIVE, remainingQty: { $ne: null } }).session(
    session ?? null,
  );
}

/** Compte les lots actifs restants pour PLUSIEURS ingredients en une requete. */
async function loadLotsCounts(ingredientIds: string[]): Promise<Map<string, number>> {
  if (ingredientIds.length === 0) return new Map();
  const rows = await StockLotModel.aggregate<{ _id: string; n: number }>([
    {
      $match: {
        ingredientId: { $in: ingredientIds },
        status: LotStatus.ACTIVE,
        remainingQty: { $ne: null },
      },
    },
    { $group: { _id: '$ingredientId', n: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [r._id, r.n]));
}

async function loadCategories(rows: Array<{ categoryId?: string | null }>): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((i) => i.categoryId).filter((x): x is string => x !== null))];
  if (ids.length === 0) return new Map();
  const cats = await CategoryModel.find({ _id: { $in: ids } }, { name: 1 });
  return new Map(cats.map((c) => [String(c._id), c.name]));
}

async function categoryName(session: ClientSession | undefined, categoryId: string): Promise<string | null> {
  const cat = await CategoryModel.findById(categoryId, { name: 1 }).session(session ?? null);
  return cat?.name ?? null;
}

function toView(i: Ingredient, stock: number, lotsCount: number, categoryName: string | null): IngredientView {
  return {
    id: i._id,
    name: i.name,
    categoryId: i.categoryId ?? null,
    categoryName,
    baseUnit: i.baseUnit,
    minStock: i.minStock,
    expiryWarningDays: i.expiryWarningDays,
    location: i.location ?? null,
    active: i.active,
    stock: dec(stock),
    belowMinStock: stock < Number(i.minStock),
    lotsCount,
    createdAt: i.createdAt,
    updatedAt: i.updatedAt,
  };
}
