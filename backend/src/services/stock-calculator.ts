import type { ClientSession } from 'mongoose';
import { Errors } from '../lib/errors';
import { dec } from '../lib/decimal';
import { BaseUnit } from '../lib/units';
import { LotStatus, StockLotModel, type StockLot } from '../models/stock-lot';
import { MovementDirection, MovementType, StockMovementModel, type StockMovement } from '../models/stock-movement';
import { IngredientModel, type Ingredient } from '../models/ingredient';

/**
 * Source de verite du stock : les MOUVEMENTS VALIDES (Etape 4).
 * Le stock d'un ingredient n'est jamais lu dans une colonne figee ; il est
 * recalculé a chaque demande. `StockLot.remainingQty` n'est qu'un cache tenu
 * dans la meme transaction pour trier les lots (FEFO).
 *
 * MongoDB : les methodes qui doivent participer a une transaction recoivent le
 * `ClientSession` et le passent a chaque requete (`.session(session)`).
 * Port fidele de backend/src/stock/stock-calculator.ts.
 */

/** Signe applique a une quantite selon le type de mouvement. */
export function signedQuantity(m: Pick<StockMovement, 'type' | 'quantity' | 'direction'>): number {
  const q = Number(m.quantity);
  if (m.type === MovementType.ENTRY) return q;
  if (m.type === MovementType.EXIT || m.type === MovementType.LOSS) return -q;
  if (m.type === MovementType.CORRECTION) return m.direction === MovementDirection.INCREASE ? q : -q;
  return 0;
}

/** Stock courant d'UN ingredient : somme signee des mouvements. */
export async function stockOf(
  session: ClientSession | undefined,
  organizationId: string,
  ingredientId: string,
): Promise<number> {
  const rows = await StockMovementModel.find({ organizationId, ingredientId }).session(session ?? null);
  return rows.reduce((sum, m) => sum + signedQuantity(m), 0);
}

/** Stocks de TOUS les ingredients actifs en une seule passe (ecrans de liste). */
export async function stocksByOrganization(
  session: ClientSession | undefined,
  organizationId: string,
): Promise<Map<string, number>> {
  // Addition exacte en Decimal128 (les quantites sont stockees en chaines) :
  // $sum d'un aggregate, converti en nombre en sortie.
  const rows = await StockMovementModel.aggregate<{ _id: string; stock: unknown }>([
    { $match: { organizationId } },
    {
      $group: {
        _id: '$ingredientId',
        stock: {
          $sum: {
            $switch: {
              branches: [
                { case: { $eq: ['$type', MovementType.ENTRY] }, then: { $toDouble: '$quantity' } },
                {
                  case: { $in: ['$type', [MovementType.EXIT, MovementType.LOSS]] },
                  then: { $subtract: [0, { $toDouble: '$quantity' }] },
                },
                {
                  case: {
                    $and: [
                      { $eq: ['$type', MovementType.CORRECTION] },
                      { $eq: ['$direction', MovementDirection.INCREASE] },
                    ],
                  },
                  then: { $toDouble: '$quantity' },
                },
                {
                  case: { $eq: ['$type', MovementType.CORRECTION] },
                  then: { $subtract: [0, { $toDouble: '$quantity' }] },
                },
              ],
              default: 0,
            },
          },
        },
      },
    },
  ]).session(session ?? null);
  return new Map(rows.map((r) => [r._id, Number(r.stock)]));
}

/**
 * Lots d'un ingredient tries FEFO : peremption croissante (les dates inconnues
 * en dernier, reserves plutot que jetees), puis anciennete. Seuls les lots
 * UTILISABLES (ACTIFS, avec du stock) sont retournes.
 */
export async function usableLots(
  session: ClientSession | undefined,
  organizationId: string,
  ingredientId: string,
): Promise<StockLot[]> {
  const lots = await StockLotModel.find({ organizationId, ingredientId, status: LotStatus.ACTIVE })
    .sort({ createdAt: 1 })
    .session(session ?? null);
  return lots
    .filter((l) => Number(l.remainingQty) > 0)
    .sort((a, b) => {
      if (a.expiryDate && b.expiryDate) return a.expiryDate.getTime() - b.expiryDate.getTime();
      if (a.expiryDate) return -1;
      if (b.expiryDate) return 1;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });
}

/**
 * Verrouille un lot dans la transaction (ancien verrou pessimiste).
 * En MongoDB l'equivalent est la transaction elle-meme : deux transactions qui
 * ecrivent le meme lot entrent en conflit d'ecriture, `withTransaction` rejoue
 * la seconde avec une lecture fraiche. Ici on garantit seulement l'appartenance
 * (404 cross-organisation) ; les ecritures suivantes se font via `refreshLotCache`.
 */
export async function lockLot(
  session: ClientSession | undefined,
  organizationId: string,
  lotId: string,
): Promise<StockLot> {
  const lot = await StockLotModel.findOne({ _id: lotId, organizationId }).session(session ?? null);
  // 404 et pas 403 : on ne revele pas l'existence d'un lot d'un autre restaurant.
  if (!lot) throw Errors.notFound('Lot introuvable.');
  return lot;
}

/** Recalcule et ecrit le cache remainingQty d'un lot depuis ses mouvements. */
export async function refreshLotCache(session: ClientSession | undefined, lot: StockLot): Promise<void> {
  const movements = await StockMovementModel.find({ lotId: lot._id }).session(session ?? null);
  const remaining = movements.reduce((sum, m) => sum + signedQuantity(m), 0);
  const nextRemaining = dec(Math.max(0, remaining));
  const nextStatus =
    remaining <= 0 ? LotStatus.CONSUMED : lot.status === LotStatus.EXPIRED ? LotStatus.EXPIRED : LotStatus.ACTIVE;
  // Ecriture conditionnelle : ne modifie le lot que s'il appartient toujours
  // a l'organisation (protection identique au verrou d'origine).
  await StockLotModel.updateOne(
    { _id: lot._id, organizationId: lot.organizationId },
    { $set: { remainingQty: nextRemaining, status: nextStatus } },
    { session },
  );
  lot.remainingQty = nextRemaining;
  lot.status = nextStatus;
}

/** Charge un ingredient et refuse ceux des autres restaurants (404). */
export async function requireIngredient(
  session: ClientSession | undefined,
  organizationId: string,
  ingredientId: string,
): Promise<Ingredient> {
  const found = await IngredientModel.findOne({ _id: ingredientId, organizationId }).session(session ?? null);
  if (!found) throw Errors.notFound('Ingrédient introuvable.');
  return found;
}

/** Charge plusieurs ingredients en verifiant qu'ils appartiennent tous a l'organisation. */
export async function requireIngredients(
  session: ClientSession | undefined,
  organizationId: string,
  ingredientIds: string[],
): Promise<Ingredient[]> {
  if (ingredientIds.length === 0) return [];
  const found = await IngredientModel.find({ _id: { $in: ingredientIds }, organizationId }).session(session ?? null);
  if (found.length !== new Set(ingredientIds).size) throw Errors.notFound('Ingrédient introuvable.');
  return found;
}

/** Unite de base d'un ingredient (le serveur convertit, jamais le navigateur). */
export function baseUnitOf(ingredient: Ingredient): BaseUnit {
  return ingredient.baseUnit as BaseUnit;
}
