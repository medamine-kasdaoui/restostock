import mongoose from 'mongoose';
import { loadEnvConfig } from '@next/env';
import { loadEnv } from '../src/lib/env';
import { BaseUnit } from '../src/lib/units';
import { IngredientModel } from '../src/models/ingredient';
import { LotStatus, StockLotModel } from '../src/models/stock-lot';
import { MovementSourceType, MovementType, StockMovementModel } from '../src/models/stock-movement';

loadEnvConfig(process.cwd());
const env = loadEnv();
async function main() {
 await mongoose.connect(env.mongo.uri, { serverSelectionTimeoutMS: 5000 });
 try {
  const db = mongoose.connection.db;
  if (!db) throw new Error('Base MongoDB indisponible.');
  const legacy = await db.collection('stock_items').find({}).toArray();
  const existingIngredients = await IngredientModel.countDocuments({});
  const existingLots = await StockLotModel.countDocuments({});
  const existingTypedMovements = await StockMovementModel.countDocuments({ ingredientId: { $exists: true } });
  if (existingIngredients || existingLots || existingTypedMovements) {
    throw new Error(`Migration arrêtée sans modification : le stock central contient déjà des données (ingrédients=${existingIngredients}, lots=${existingLots}, mouvements=${existingTypedMovements}).`);
  }
  if (!legacy.length) throw new Error('Aucun stock Production à relier.');

  const session = await mongoose.startSession();
  let linked = 0;
  let openingLots = 0;
  try {
    await session.withTransaction(async () => {
      for (const item of legacy) {
        const baseUnit = item.baseUnit === 'g' ? BaseUnit.G : item.baseUnit === 'ml' ? BaseUnit.ML : item.baseUnit === 'piece' ? BaseUnit.PIECE : null;
        if (!baseUnit || typeof item.organizationId !== 'string' || typeof item.name !== 'string') {
          throw new Error(`Ingrédient Production invalide (${String(item._id)}).`);
        }
        const ingredientId = String(item._id);
        const quantity = Number(item.quantityOnHand ?? 0);
        if (!Number.isFinite(quantity) || quantity < 0) throw new Error(`Quantité Production invalide pour ${item.name}.`);
        await IngredientModel.create([{
          _id: ingredientId,
          organizationId: item.organizationId,
          name: item.name,
          supplierProductId: item.supplierProductId ?? null,
          baseUnit,
          minStock: Number(item.reorderLevel ?? 0).toFixed(3),
          active: item.active !== false,
        }], { session });
        linked++;
        if (quantity > 0) {
          const [lot] = await StockLotModel.create([{
            organizationId: item.organizationId,
            ingredientId,
            lotNumber: `MIG-${ingredientId.slice(0, 8)}`,
            receivedQty: quantity.toFixed(3),
            remainingQty: quantity.toFixed(3),
            unitCost: Number(item.unitCostTnd ?? 0).toFixed(3),
            receivedAt: item.createdAt ?? new Date(),
            status: LotStatus.ACTIVE,
          }], { session });
          await StockMovementModel.create([{
            organizationId: item.organizationId,
            ingredientId,
            lotId: lot._id,
            type: MovementType.ENTRY,
            quantity: quantity.toFixed(3),
            sourceType: MovementSourceType.INVENTORY,
            sourceId: ingredientId,
            reason: 'Reprise du stock Production existant',
            createdBy: 'system-migration',
          }], { session });
          openingLots++;
        }
      }
    });
  } finally {
    await session.endSession();
  }
  console.log(JSON.stringify({ linkedIngredients: linked, openingLots, recipesKeptOnSameIds: await db.collection('recipes').countDocuments() }));
 } finally {
   await mongoose.disconnect();
 }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : 'Migration échouée.'); process.exitCode = 1; });
