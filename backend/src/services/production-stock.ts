import mongoose, { Model, type ClientSession } from 'mongoose';
import { IngredientModel } from '@/models/ingredient';
import { StockLotModel, LotStatus } from '@/models/stock-lot';
import { StockMovementModel, MovementDirection, MovementSourceType, MovementType } from '@/models/stock-movement';
import { stockOf, stocksByOrganization, usableLots, refreshLotCache } from '@/services/stock-calculator';
import { evaluateIngredients } from '@/services/alerts';
import { dec } from '@/lib/decimal';
import { BaseUnit as InventoryBaseUnit } from '@/lib/units';
import { StockItem } from '@/models/production';

export const roundQuantity = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;
export const roundTnd = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;
export const UNIT_INFO = {
  g: { base: 'g', factor: 1, label: 'g' }, kg: { base: 'g', factor: 1000, label: 'kg' },
  ml: { base: 'ml', factor: 1, label: 'ml' }, l: { base: 'ml', factor: 1000, label: 'l' },
  piece: { base: 'piece', factor: 1, label: 'pièce' },
} as const;
export type RecipeUnit = keyof typeof UNIT_INFO;
export type ProductionBaseUnit = (typeof UNIT_INFO)[RecipeUnit]['base'];

export function toBase(value: number, unit: RecipeUnit) {
  const info = UNIT_INFO[unit];
  return { baseUnit: info.base as ProductionBaseUnit, quantity: roundQuantity(value * info.factor), factor: info.factor };
}
export function compatibleUnit(unit: RecipeUnit, baseUnit: string) { return UNIT_INFO[unit].base === baseUnit.toLocaleLowerCase('en'); }
export function costForQuantity(quantity: number, unit: RecipeUnit, unitCostTnd: number) {
  return roundTnd(toBase(quantity, unit).quantity * unitCostTnd);
}
export function invalid(deps: any, status: number, code: string, message: string, fields?: Record<string, string>): never {
  deps.fail(status, code, message, fields);
  throw Object.assign(new Error(message), { status, code, fields });
}

function productionUnit(unit: string) { return unit === InventoryBaseUnit.G ? 'g' : unit === InventoryBaseUnit.ML ? 'ml' : 'piece'; }
function stockDto(ingredient: any, quantity: number, unitCostTnd: number, version = 1) {
  return {
    _id: String(ingredient._id), organizationId: ingredient.organizationId, name: ingredient.name,
    baseUnit: productionUnit(ingredient.baseUnit), quantityOnHand: roundQuantity(quantity),
    unitCostTnd: roundTnd(unitCostTnd), reorderLevel: Number(ingredient.minStock ?? 0),
    active: Boolean(ingredient.active), version, updatedAt: ingredient.updatedAt,
    supplierProductId: ingredient.supplierProductId ?? null,
  };
}
async function averageCost(orgId: string, ingredientId: string, session?: ClientSession) {
  const lots = await usableLots(session, orgId, ingredientId);
  const qty = lots.reduce((sum, lot) => sum + Number(lot.remainingQty), 0);
  if (!qty) return 0;
  return lots.reduce((sum, lot) => sum + Number(lot.remainingQty) * Number(lot.unitCost ?? 0), 0) / qty;
}
export async function getProductionStock(orgId: string, stockId: string, session?: ClientSession) {
  const ingredient: any = await IngredientModel.findOne({ _id: stockId, organizationId: orgId, active: true }).session(session ?? null).lean();
  if (!ingredient) return null;
  const [quantity, cost] = await Promise.all([stockOf(session, orgId, stockId), averageCost(orgId, stockId, session)]);
  return stockDto(ingredient, quantity, cost);
}
export async function listProductionStock(orgId: string, options: { activeOnly?: boolean; positiveOnly?: boolean } = {}, session?: ClientSession) {
  const query: any = { organizationId: orgId };
  if (options.activeOnly) query.active = true;
  const ingredients: any[] = await IngredientModel.find(query).sort({ active: -1, name: 1 }).session(session ?? null).lean();
  const quantities = await stocksByOrganization(session, orgId);
  const output = await Promise.all(ingredients.map(async ingredient => stockDto(ingredient, quantities.get(String(ingredient._id)) ?? 0, await averageCost(orgId, String(ingredient._id), session))));
  return output.filter(item => !options.positiveOnly || item.quantityOnHand > 0);
}
export async function getProductionStocksByIds(orgId: string, ids: string[], session?: ClientSession) {
  if (!ids.length) return [];
  const ingredients: any[] = await IngredientModel.find({ _id: { $in: ids }, organizationId: orgId, active: true }).session(session ?? null).lean();
  const quantities = await stocksByOrganization(session, orgId);
  return Promise.all(ingredients.map(async ingredient => stockDto(ingredient, quantities.get(String(ingredient._id)) ?? 0, await averageCost(orgId, String(ingredient._id), session))));
}

/** Every Production mutation is recorded in the same lot and movement ledger as Inventory. */
export async function applyStockDelta(args: {
  organizationId: string; stockItemId: string; delta: number; kind: 'OPENING' | 'ADJUSTMENT' | 'PRODUCTION' | 'PURCHASE_RECEIPT';
  sourceId: string; membershipId: string; note?: string | null; session: ClientSession; unitCostTnd?: number;
}) {
  const ingredient: any = await IngredientModel.findOne({ _id: args.stockItemId, organizationId: args.organizationId, active: true }).session(args.session);
  if (!ingredient) throw Object.assign(new Error('Ingrédient introuvable ou archivé.'), { code: 'STOCK_ITEM_NOT_FOUND' });
  const delta = roundQuantity(args.delta);
  if (!Number.isFinite(delta) || delta === 0) throw Object.assign(new Error('Le mouvement de stock doit être différent de zéro.'), { code: 'STOCK_DELTA_INVALID' });
  const current = await stockOf(args.session, args.organizationId, args.stockItemId);
  if (delta < 0 && current + delta < -0.0001) {
    throw Object.assign(new Error(`Stock insuffisant pour « ${ingredient.name} » (disponible : ${roundQuantity(current)} ${productionUnit(ingredient.baseUnit)}).`), { code: 'STOCK_INSUFFICIENT', itemId: args.stockItemId, available: current });
  }
  const sourceUuid = args.sourceId.match(/[0-9a-f]{8}-[0-9a-f-]{27,}/i)?.[0]?.slice(0, 36) ?? null;
  const common = { organizationId: args.organizationId, ingredientId: args.stockItemId, sourceType: MovementSourceType.INVENTORY, sourceId: sourceUuid, createdBy: args.membershipId };
  if (delta > 0 && (args.kind === 'OPENING' || args.kind === 'PURCHASE_RECEIPT')) {
    const [lot] = await StockLotModel.create([{
      organizationId: args.organizationId, ingredientId: args.stockItemId, lotNumber: `AUTO-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      receivedQty: dec(delta), remainingQty: dec(delta), unitCost: dec(args.unitCostTnd ?? await averageCost(args.organizationId, args.stockItemId, args.session)), receivedAt: new Date(), status: LotStatus.ACTIVE,
    }], { session: args.session });
    await StockMovementModel.create([{ ...common, lotId: lot._id, type: MovementType.ENTRY, quantity: dec(delta), reason: args.note ?? 'Entrée de stock depuis Production' }], { session: args.session });
    await refreshLotCache(args.session, lot);
  } else {
    let left = Math.abs(delta);
    const lots = delta < 0 ? await usableLots(args.session, args.organizationId, args.stockItemId) : [];
    if (delta < 0 && !lots.length) throw Object.assign(new Error(`Aucun lot utilisable pour « ${ingredient.name} ».`), { code: 'STOCK_INSUFFICIENT' });
    const targets = delta > 0 ? [null] : lots;
    for (const lot of targets) {
      if (left <= 0) break;
      const take = delta > 0 ? left : Math.min(left, Number(lot!.remainingQty));
      const correction = delta > 0 || args.kind === 'ADJUSTMENT';
      await StockMovementModel.create([{
        ...common, lotId: lot?._id ?? null,
        type: correction ? MovementType.CORRECTION : MovementType.EXIT,
        direction: correction ? (delta > 0 ? MovementDirection.INCREASE : MovementDirection.DECREASE) : null,
        quantity: dec(take), reason: args.note ?? (args.kind === 'PRODUCTION' ? 'Consommation en cuisine' : 'Mouvement depuis Production'),
      }], { session: args.session });
      if (lot) await refreshLotCache(args.session, lot);
      left -= take;
    }
  }
  await evaluateIngredients(args.session, args.organizationId, [args.stockItemId]);
  return { item: stockDto(ingredient, current + delta, await averageCost(args.organizationId, args.stockItemId, args.session)), quantityOnHand: roundQuantity(current + delta), unitCostTnd: await averageCost(args.organizationId, args.stockItemId, args.session) };
}

export async function inStockTransaction<T>(run: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try { let result!: T; await session.withTransaction(async () => { result = await run(session); }); return result; }
  finally { await session.endSession(); }
}

export async function recordAcceptedPurchaseItems(args: {
  organizationId: string; receiptId: string; membershipId: string; items: Array<{ productId: string; productName: string; unit: string; quantity: number; unitCostTnd: number }>;
  session: ClientSession;
}) {
  let acceptedItems = 0; let skippedItems = 0;
  const aliases: Record<string, RecipeUnit> = { g: 'g', gr: 'g', gramme: 'g', grammes: 'g', kg: 'kg', kilo: 'kg', kilos: 'kg', kilogramme: 'kg', kilogrammes: 'kg', ml: 'ml', millilitre: 'ml', millilitres: 'ml', l: 'l', litre: 'l', litres: 'l', piece: 'piece', pieces: 'piece', unite: 'piece', unites: 'piece', pc: 'piece', pcs: 'piece' };
  for (const incoming of args.items) {
    const normalized = incoming.unit.trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const unit = aliases[normalized];
    if (!unit || !Number.isFinite(incoming.quantity) || incoming.quantity <= 0 || !Number.isFinite(incoming.unitCostTnd) || incoming.unitCostTnd < 0) { skippedItems++; continue; }
    const converted = toBase(incoming.quantity, unit);
    let ingredient: any = await IngredientModel.findOne({ organizationId: args.organizationId, supplierProductId: incoming.productId, active: true }).session(args.session);
    if (!ingredient) ingredient = await IngredientModel.findOne({ organizationId: args.organizationId, name: incoming.productName, active: true }).session(args.session);
    if (ingredient && (productionUnit(ingredient.baseUnit) !== converted.baseUnit || (ingredient.supplierProductId && ingredient.supplierProductId !== incoming.productId))) { skippedItems++; continue; }
    if (!ingredient) {
      const legacy: any = await (StockItem as Model<any>).findOne({ organizationId: args.organizationId, supplierProductId: incoming.productId }).session(args.session).lean();
      try {
        const [created] = await IngredientModel.create([{
          _id: legacy?._id, organizationId: args.organizationId, supplierProductId: incoming.productId, name: incoming.productName,
          baseUnit: converted.baseUnit === 'g' ? InventoryBaseUnit.G : converted.baseUnit === 'ml' ? InventoryBaseUnit.ML : InventoryBaseUnit.PIECE,
          minStock: dec(legacy?.reorderLevel ?? 0), active: true,
        }], { session: args.session });
        ingredient = created;
      } catch (error: any) { if (error?.code === 11000) { skippedItems++; continue; } throw error; }
    }
    if (!ingredient.supplierProductId) {
      ingredient.supplierProductId = incoming.productId;
      await ingredient.save({ session: args.session });
    }
    const duplicate = await StockMovementModel.exists({ organizationId: args.organizationId, ingredientId: String(ingredient._id), sourceId: args.receiptId, type: MovementType.ENTRY }).session(args.session);
    if (duplicate) { acceptedItems++; continue; }
    await applyStockDelta({ organizationId: args.organizationId, stockItemId: String(ingredient._id), delta: converted.quantity, kind: 'PURCHASE_RECEIPT', sourceId: args.receiptId, membershipId: args.membershipId, unitCostTnd: incoming.unitCostTnd / converted.factor, note: `Réception fournisseur · ${args.receiptId}`, session: args.session });
    acceptedItems++;
  }
  return { mode: (skippedItems ? 'PARTIAL' : 'CONNECTED') as 'PARTIAL' | 'CONNECTED', acceptedItems, skippedItems };
}

export function stockItemView(item: any) {
  return {
    id: item._id?.toString?.() ?? String(item._id), name: item.name, baseUnit: item.baseUnit,
    quantityOnHand: Number(item.quantityOnHand), unitCostTnd: Number(item.unitCostTnd),
    reorderLevel: Number(item.reorderLevel ?? 0), active: Boolean(item.active), version: Number(item.version ?? 1), updatedAt: item.updatedAt,
  };
}
