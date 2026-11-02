import { randomBytes } from 'node:crypto';
import { loadEnvConfig } from '@next/env';
import mongoose from 'mongoose';
import { loadEnv } from '../src/lib/env';
import { BaseUnit } from '../src/lib/units';
import { LineStatus, OrderChannel, OrderPaymentMethod, OrderStatus, PaymentStatus } from '../src/lib/order.enums';
import { IngredientModel } from '../src/models/ingredient';
import { OrderCounterModel, OrderModel } from '../src/models/order';
import { OrganizationModel } from '../src/models/organization';
import { Recipe } from '../src/models/production';
import { MovementType, StockMovementModel } from '../src/models/stock-movement';
import { applyStockDelta, inStockTransaction, toBase, type RecipeUnit } from '../src/services/production-stock';
import { stockOf } from '../src/services/stock-calculator';

loadEnvConfig(process.cwd());
const FIXTURE_NAMESPACE = 'f0000000-0000-4000-8000-';
const idFor = (suffix: string) => `${FIXTURE_NAMESPACE}${suffix.padStart(12, '0')}`;
const fixtureActor = idFor('99');

async function main() {
  await mongoose.connect(loadEnv().mongo.uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const organization: any = await OrganizationModel.findOne({ name: 'Le Jasmin', type: 'RESTAURANT', status: 'ACTIVE' }).lean();
    if (!organization) throw new Error('Restaurant de démonstration « Le Jasmin » introuvable.');
    const orgId = String(organization._id);

    const herbId = idFor('9001');
    const herbExists = await IngredientModel.exists({ _id: herbId, organizationId: orgId });
    if (!herbExists) {
      await IngredientModel.create({ _id: herbId, organizationId: orgId, name: 'Menthe fraîche · Démo', baseUnit: BaseUnit.G, minStock: '100.000', expiryWarningDays: 7, location: 'Réserve de démonstration', active: true });
    }
    if (!(await StockMovementModel.exists({ organizationId: orgId, ingredientId: herbId, sourceId: idFor('9002'), type: MovementType.ENTRY }))) {
      await inStockTransaction(async (session) => {
        await applyStockDelta({ organizationId: orgId, stockItemId: herbId, delta: 800, kind: 'OPENING', sourceId: idFor('9002'), membershipId: fixtureActor, unitCostTnd: 0.012, note: 'Stock de démonstration', session });
      });
    }

    const recipeId = idFor('9010');
    if (!(await Recipe.exists({ _id: recipeId }))) {
      // Tolère les deux libellés de tomate présents en base (« Tomate » du marché, « Tomate fraîche » historique).
      const tomato: any = await IngredientModel.findOne({ organizationId: orgId, name: { $in: ['Tomate', 'Tomate fraîche'] }, active: true }).lean();
      if (!tomato) throw new Error('Ingrédient « Tomate » introuvable pour la recette de démonstration (lancer npm run seed:all).');
      await Recipe.create({
        _id: recipeId, organizationId: orgId, name: 'Salade fraîche à la menthe · Démo', category: 'Entrées',
        description: 'Fiche de démonstration pour vérifier le circuit chef → patron → menu.',
        instructions: ['Laver et ciseler la menthe.', 'Découper les tomates.', 'Mélanger et assaisonner avant de servir.'],
        allergens: [], yieldPortions: 2, prepMinutes: 10, sellingPriceTnd: 5.5, otherCostPerPortionTnd: null,
        ingredients: [
          { stockItemId: herbId, quantity: 10, unit: 'g' },
          { stockItemId: String(tomato._id), quantity: 160, unit: 'g' },
        ],
        menuEnabled: false, approvalStatus: 'PENDING_APPROVAL', approvalRequestedByMembershipId: fixtureActor,
        approvalSubmittedAt: new Date(), menuDescription: 'Recette de démonstration à valider.', version: 1,
      });
    }

    const settings = await mongoose.connection.db!.collection('restaurant_settings').findOne({ _id: orgId });
    const timezone = String(settings?.timezone ?? 'Africa/Tunis');
    const dateParts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const dateValue = (type: string) => dateParts.find((part) => part.type === type)?.value ?? '';
    const businessDate = `${dateValue('year')}-${dateValue('month')}-${dateValue('day')}`;
    const existingToday: any[] = await OrderModel.find({ organizationId: orgId, businessDate }).select('dailyNumber').lean();
    let dailyNumber = Math.max(0, ...existingToday.map((order) => Number(order.dailyNumber))) + 1;

    const pendingId = idFor('9101');
    if (!(await OrderModel.exists({ _id: pendingId }))) {
      const recipe: any = await Recipe.findOne({ organizationId: orgId, archivedAt: null, menuEnabled: true }).sort({ name: 1 }).lean();
      if (!recipe) throw new Error('Aucune recette publiée ne permet de créer la commande de démonstration.');
      const lineId = idFor('9102');
      const unitPrice = Number(recipe.sellingPriceTnd);
      const now = new Date();
      await OrderModel.create({
        _id: pendingId, organizationId: orgId, channel: OrderChannel.PICKUP, status: OrderStatus.PENDING, paymentStatus: PaymentStatus.DUE,
        businessDate, dailyNumber, subtotal: unitPrice, deliveryFee: 0, total: unitPrice, currency: settings?.currency ?? 'TND',
        customerName: 'Client Démo — à valider', customerPhone: '+21620000001', tableLabel: null,
        lines: [{ _id: lineId, dishId: String(recipe._id), dishNameSnapshot: recipe.name, unitPrice, quantity: 1, lineTotal: unitPrice, status: LineStatus.TODO, options: [], notes: 'Commande de démonstration à accepter.' }],
        events: [{ fromStatus: null, toStatus: OrderStatus.PENDING, action: 'created', actorMembershipId: null, actorRole: 'CUSTOMER', reason: 'Commande de démonstration', createdAt: now }],
        payments: [], incidents: [], delivery: null, acceptedAt: null, readyAt: null, completedAt: null, trackingToken: `demo-${randomBytes(18).toString('base64url')}`,
        estimatedPreparationMinutes: loadEnv().orderDefaultPreparationMinutes, estimateSource: 'STANDARD', version: 1, createdAt: now, updatedAt: now,
      });
      dailyNumber++;
    }

    const preparationId = idFor('9201');
    if (!(await OrderModel.exists({ _id: preparationId }))) {
      const candidates: any[] = await Recipe.find({ organizationId: orgId, archivedAt: null, menuEnabled: true }).sort({ name: 1 }).lean();
      let chosen: any = null;
      for (const recipe of candidates) {
        let enough = true;
        for (const ingredient of recipe.ingredients ?? []) {
          const stock = await stockOf(undefined, orgId, String(ingredient.stockItemId));
          const needed = toBase(Number(ingredient.quantity) / Number(recipe.yieldPortions), ingredient.unit as RecipeUnit).quantity;
          if (stock < needed) { enough = false; break; }
        }
        if (enough) { chosen = recipe; break; }
      }
      if (!chosen) throw new Error('Aucune recette publiée ne dispose d’assez de stock pour la commande de démonstration.');
      const lineId = idFor('9202');
      const now = new Date();
      const acceptedAt = new Date(now.getTime() - 5 * 60_000);
      const unitPrice = Number(chosen.sellingPriceTnd);
      const total = unitPrice;
      await inStockTransaction(async (session) => {
        for (const ingredient of chosen.ingredients ?? []) {
          const quantity = toBase(Number(ingredient.quantity) / Number(chosen.yieldPortions), ingredient.unit as RecipeUnit).quantity;
          await applyStockDelta({ organizationId: orgId, stockItemId: String(ingredient.stockItemId), delta: -quantity, kind: 'PRODUCTION', sourceId: preparationId, membershipId: fixtureActor, note: 'Commande de démonstration · préparation cuisine', session });
        }
        await OrderModel.create([{
          _id: preparationId, organizationId: orgId, channel: OrderChannel.PICKUP, status: OrderStatus.IN_PREPARATION, paymentStatus: PaymentStatus.PAID,
          businessDate, dailyNumber, subtotal: total, deliveryFee: 0, total, currency: settings?.currency ?? 'TND',
          customerName: 'Client Démo — en cuisine', customerPhone: '+21620000002', tableLabel: null,
          lines: [{ _id: lineId, dishId: String(chosen._id), dishNameSnapshot: chosen.name, unitPrice, quantity: 1, lineTotal: total, status: LineStatus.IN_PROGRESS, options: [], notes: 'Commande de démonstration en préparation.' }],
          events: [
            { fromStatus: null, toStatus: OrderStatus.PENDING, action: 'created', actorMembershipId: null, actorRole: 'CUSTOMER', reason: 'Commande de démonstration', createdAt: now },
            { fromStatus: OrderStatus.PENDING, toStatus: OrderStatus.ACCEPTED, action: 'accept', actorMembershipId: fixtureActor, actorRole: 'PATRON', reason: null, createdAt: acceptedAt },
            { fromStatus: OrderStatus.ACCEPTED, toStatus: OrderStatus.IN_PREPARATION, action: 'start', actorMembershipId: fixtureActor, actorRole: 'CHEF', reason: null, createdAt: now },
          ],
          payments: [{ _id: idFor('9203'), amount: total, cashReceived: total, changeReturned: 0, method: OrderPaymentMethod.CASH, reversesPaymentId: null, reason: null, recordedByMembershipId: fixtureActor, createdAt: acceptedAt }],
          incidents: [], delivery: null, acceptedAt, readyAt: null, completedAt: null, trackingToken: `demo-${randomBytes(18).toString('base64url')}`,
          estimatedPreparationMinutes: Number(chosen.prepMinutes ?? loadEnv().orderDefaultPreparationMinutes), estimateSource: 'STANDARD', version: 1, createdAt: now, updatedAt: now,
        }], { session });
      });
      dailyNumber++;
    }

    await OrderCounterModel.updateOne({ organizationId: orgId, businessDate }, { $max: { sequence: dailyNumber - 1 } }, { upsert: true });
    const counts = {
      ingredients: await IngredientModel.countDocuments({ organizationId: orgId }),
      activeRecipes: await Recipe.countDocuments({ organizationId: orgId, archivedAt: null }),
      pendingRecipeApprovals: await Recipe.countDocuments({ organizationId: orgId, approvalStatus: 'PENDING_APPROVAL', archivedAt: null }),
      foodOrders: await OrderModel.countDocuments({ organizationId: orgId, businessDate }),
      pendingFoodOrders: await OrderModel.countDocuments({ organizationId: orgId, businessDate, status: OrderStatus.PENDING }),
      foodOrdersInPreparation: await OrderModel.countDocuments({ organizationId: orgId, businessDate, status: OrderStatus.IN_PREPARATION }),
    };
    console.log(JSON.stringify({ demoIngredientId: herbId, demoRecipeId: recipeId, demoFoodOrderIds: [pendingId, preparationId], counts }));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : 'Seed Commandes et Production échoué.'); process.exitCode = 1; });
