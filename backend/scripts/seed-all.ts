/**
 * seed-all.ts — remplissage complet de la base de démonstration (idempotent).
 *
 * À lancer dans cet ordre avant les seeds d'équipe :
 *   npm run seed:all           (ce script)
 *   npm run seed:marketplace   (8 demandes d'achat + reçus de l'équipe)
 *   npm run seed:food          (menthe, commande en attente, run cuisine de l'équipe)
 *
 * Ce que ce script prépare :
 *  1. normalise le libellé « Huile d’olive » (apostrophe courbe attendue par les fixtures) ;
 *  2. crée le fournisseur « Marché Central Tunis » + son catalogue (Tomate, Œuf, Huile d’olive)
 *     et corrige « fromage » -> « Fromage » (unité kg) chez la Fromagerie du Cap Bon ;
 *  3. fiscalité (tax_settings) ;
 *  4. stock d'ouverture de TOUS les ingrédients actifs (voies legales : lots + mouvements,
 *     alertes recalculées par applyStockDelta) ;
 *  5. carte du menu (recettes approuvées, menuEnabled) + 2 recettes d'atelier + 1 en attente
 *     d'approbation (démo du circuit de validation) ;
 *  6. 2 campagnes de production (consommation de stock + production_runs) ;
 *  7. commandes d'hier et d'aujourd'hui dans tous les états (caisse, cuisine, livraison, annulée) ;
 *  8. écritures financières (charges + recettes) ;
 *  9. scans IA de plats (dish_images PNG + dish_models GLB).
 *
 * Les collections stock_items / production_movements restent vides par conception :
 * le pont Production <-> Inventaire écrit dans ingredients + stock_lots + stock_movements
 * (voir src/services/production-stock.ts).
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { loadEnvConfig } from '@next/env';
import mongoose from 'mongoose';
import { loadEnv } from '../src/lib/env';
import { IngredientModel } from '../src/models/ingredient';
import { MembershipModel } from '../src/models/membership';
import { OrderCounterModel, OrderModel } from '../src/models/order';
import { OrganizationModel } from '../src/models/organization';
import { FinanceEntryModel } from '../src/models/finance-entry';
import { SupplierProduct, PurchaseRequest } from '../src/models/marketplace';
import { TaxSettingsModel } from '../src/models/tax-settings';
import { DishImage, DishModel, ProductionRun, Recipe } from '../src/models/production';
import { applyStockDelta, inStockTransaction } from '../src/services/production-stock';
import { stocksByOrganization } from '../src/services/stock-calculator';

loadEnvConfig(process.cwd());

const NS = 'b1000000-0000-4000-8000-';
const idFor = (suffix: string) => `${NS}${suffix.padStart(12, '0')}`;
const ORG_NAME = 'Le Jasmin';
const MARCHÉ = 'Marché Central Tunis';
const OIL_CURLY = 'Huile d’olive'; // apostrophe courbe : même libellé que les fixtures équipe
const now = () => new Date();
const daysAgo = (days: number, hour = 12) => {
  const d = new Date(Date.now() - days * 86_400_000);
  d.setHours(hour, (days * 17) % 60, 0, 0);
  return d;
};
const businessDateOf = (offsetDays: number, timezone: string) => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(Date.now() - offsetDays * 86_400_000));
  const at = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${at('year')}-${at('month')}-${at('day')}`;
};

async function main() {
  const uri = loadEnv().mongo.uri;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  console.log('connecté à MongoDB');

  const organization: any = await OrganizationModel.findOne({ name: ORG_NAME, type: 'RESTAURANT', status: 'ACTIVE' }).lean();
  if (!organization) throw new Error(`Organisation « ${ORG_NAME} » introuvable.`);
  const orgId = String(organization._id);
  const memberships: any[] = await MembershipModel.find({ organizationId: orgId, status: 'ACTIVE' }).lean();
  const membershipOf = (role: string) => {
    const row = memberships.find((m) => m.role === role);
    if (!row) throw new Error(`Membership ${role} introuvable dans ${ORG_NAME}.`);
    return String(row._id);
  };
  const patron = membershipOf('PATRON');
  const chef = membershipOf('CHEF');
  const caissier = membershipOf('CAISSIER');
  const livreur = membershipOf('LIVREUR');
  const timezone = String((await mongoose.connection.db!.collection('restaurant_settings').findOne({ _id: orgId }))?.timezone ?? 'Africa/Tunis');

  // ---------------------------------------------------------------- 1. normalisations
  // Les fixtures de l'équipe utilisent l'apostrophe courbe (U+2019) : on aligne tous les libellés.
  const straight = await IngredientModel.find({ organizationId: orgId, name: /'/ }).lean();
  for (const row of straight) {
    await IngredientModel.updateOne({ _id: row._id, organizationId: orgId }, { $set: { name: String(row.name).replace(/'/g, '’') } });
    console.log(`· libellé aligné (apostrophe courbe) : ${row.name}`);
  }

  const fromagerie: any = await OrganizationModel.findOne({ name: 'Fromagerie du Cap Bon', type: 'SUPPLIER' }).lean();
  if (fromagerie) {
    const fixed = await SupplierProduct.updateOne({ supplierOrganizationId: String(fromagerie._id), name: 'fromage' }, { $set: { name: 'Fromage', unit: 'kg', priceTnd: 45 } });
    if (fixed.modifiedCount) console.log('· produit fournisseur « fromage » normalisé -> « Fromage » (kg, 45 TND)');
  }

  // ---------------------------------------------------------------- 2. fournisseur Marché Central Tunis
  let marche: any = await OrganizationModel.findOne({ name: MARCHÉ, type: 'SUPPLIER' }).lean();
  if (!marche) {
    [marche] = await OrganizationModel.create([{ _id: idFor('0001'), name: MARCHÉ, type: 'SUPPLIER', status: 'ACTIVE', slug: null }]);
    console.log(`· fournisseur créé : ${MARCHÉ} (ACTIVE)`);
  }
  const marcheId = String(marche._id);
  const catalogue: Array<{ suffix: string; name: string; unit: string; priceTnd: number }> = [
    { suffix: '0002', name: 'Tomate', unit: 'kg', priceTnd: 3.8 },
    { suffix: '0003', name: 'Œuf', unit: 'piece', priceTnd: 0.32 },
    { suffix: '0004', name: OIL_CURLY, unit: 'l', priceTnd: 13.5 },
  ];
  for (const product of catalogue) {
    if (!(await SupplierProduct.exists({ supplierOrganizationId: marcheId, name: product.name }))) {
      await SupplierProduct.create({ _id: idFor(product.suffix), supplierOrganizationId: marcheId, name: product.name, unit: product.unit, priceTnd: product.priceTnd, available: true, photoUrl: null });
      console.log(`· catalogue ${MARCHÉ} : ${product.name} (${product.unit}, ${product.priceTnd} TND)`);
    }
  }

  // ---------------------------------------------------------------- 3. fiscalité
  if (!(await TaxSettingsModel.exists({ _id: orgId }))) {
    await TaxSettingsModel.create({ _id: orgId, salesRate: 19, purchaseRate: 19, expenseRate: 0, withholdingRate: 0, taxId: '1234567/A/M/N/000', fiscalYearStartMonth: 1, updatedBy: patron });
    console.log('· tax_settings créés (TVA 19 %/19 %, année fiscale janvier)');
  }

  // ---------------------------------------------------------------- 4. ingrédients manquants + stock d'ouverture
  const newIngredients: Array<{ suffix: string; name: string; baseUnit: 'G' | 'ML' | 'PIECE'; minStock: string; expiryWarningDays: number; location: string }> = [
    { suffix: '0101', name: 'Tomate', baseUnit: 'G', minStock: '2000.000', expiryWarningDays: 3, location: 'Réserve fraîcheur' },
    { suffix: '0102', name: 'Œuf', baseUnit: 'PIECE', minStock: '24.000', expiryWarningDays: 10, location: 'Réserve fraîcheur' },
  ];
  for (const spec of newIngredients) {
    if (!(await IngredientModel.exists({ organizationId: orgId, name: spec.name }))) {
      await IngredientModel.create({ _id: idFor(spec.suffix), organizationId: orgId, name: spec.name, baseUnit: spec.baseUnit, minStock: spec.minStock, expiryWarningDays: spec.expiryWarningDays, location: spec.location, active: true });
      console.log(`· ingrédient créé : ${spec.name} (${spec.baseUnit})`);
    }
  }

  // qty = quantité de base (g / ml / pièce), cost = coût unitaire de base en TND
  const opening: Array<{ name: string; qty: number; cost: number }> = [
    { name: 'Tomate', qty: 6000, cost: 0.0032 },
    { name: 'Œuf', qty: 60, cost: 0.28 },
    { name: 'Tomate fraîche', qty: 2000, cost: 0.0034 },
    { name: 'Oignon jaune', qty: 4000, cost: 0.0018 },
    { name: 'Carotte', qty: 5000, cost: 0.0024 },
    { name: 'Basilic frais', qty: 300, cost: 0.018 },
    { name: 'Poulet fermier', qty: 6000, cost: 0.014 },
    { name: 'Bœuf haché', qty: 5000, cost: 0.026 },
    { name: 'Lait entier', qty: 8000, cost: 0.0014 },
    { name: 'Mozzarella', qty: 3000, cost: 0.022 },
    { name: 'Beurre doux', qty: 2000, cost: 0.012 },
    { name: OIL_CURLY, qty: 4000, cost: 0.013 },
    { name: 'Sel fin', qty: 1500, cost: 0.0012 },
    { name: 'Poivre noir', qty: 300, cost: 0.028 },
    { name: 'Eau minérale 1 L', qty: 36, cost: 0.45 },
    { name: 'Jus d’orange', qty: 5000, cost: 0.0021 },
  ];
  // Le stock réel est la somme signée des MOUVEMENTS (source de vérité) ; les lots ne sont
  // qu'un cache FEFO dont les quantités sont des chaînes décimales : comparaison en JS, jamais en requête.
  const trueStocks = await stocksByOrganization(undefined, orgId);
  let lotsSeeded = 0;
  for (const row of opening) {
    const ingredient: any = await IngredientModel.findOne({ organizationId: orgId, name: row.name, active: true }).lean();
    if (!ingredient) { console.log(`  ! introuvable pour le stock : ${row.name}`); continue; }
    const current = trueStocks.get(String(ingredient._id)) ?? 0;
    // Stock déjà alimenté par les mouvements : rien à faire (les lots FEFO cohérents existent).
    if (current > 0.0001) continue;
    await inStockTransaction(async (session) => {
      await applyStockDelta({ organizationId: orgId, stockItemId: String(ingredient._id), delta: row.qty, kind: 'OPENING', sourceId: idFor(`2${lotsSeeded}${row.name.length}`), membershipId: patron, unitCostTnd: row.cost, note: `Stock d'ouverture · ${row.name}`, session });
    });
    lotsSeeded++;
  }
  if (lotsSeeded) console.log(`· stock d'ouverture créé : ${lotsSeeded} ingrédient(s) sans stock (lots + mouvements + alertes)`);

  // ---------------------------------------------------------------- 5. carte du menu + atelier
  const ing = async (name: string) => {
    const row: any = await IngredientModel.findOne({ organizationId: orgId, name, active: true }).lean();
    if (!row) throw new Error(`Ingrédient « ${name} » introuvable.`);
    return String(row._id);
  };
  type RecipeSpec = { suffix: string; name: string; category: string; description: string; menuDescription: string; allergens: string[]; yieldPortions: number; prepMinutes: number; price: number; menu: boolean; pending?: boolean; parts: Array<[string, number, 'g' | 'kg' | 'ml' | 'l' | 'piece']> };
  const specs: RecipeSpec[] = [
    { suffix: '1001', name: 'Bruschetta crétoise', category: 'Entrées', description: 'Pain grillé, tomate, basilic et huile d’olive.', menuDescription: 'Tomate, basilic frais et huile d’olive extra vierge.', allergens: [], yieldPortions: 4, prepMinutes: 10, price: 9, menu: true, parts: [['Tomate', 300, 'g'], ['Basilic frais', 8, 'g'], [OIL_CURLY, 20, 'ml'], ['Sel fin', 4, 'g']] },
    { suffix: '1002', name: 'Soupe du jour', category: 'Entrées', description: 'Potage de carottes et oignons, touche de beurre.', menuDescription: 'Velouté maison de carottes et oignons.', allergens: ['Lait'], yieldPortions: 4, prepMinutes: 25, price: 8.5, menu: true, parts: [['Carotte', 400, 'g'], ['Oignon jaune', 150, 'g'], ['Beurre doux', 40, 'g'], ['Lait entier', 150, 'ml'], ['Sel fin', 8, 'g']] },
    { suffix: '1003', name: 'Salade croquante', category: 'Entrées', description: 'Tomates, carottes râpées et oignon rouge.', menuDescription: 'Fraîcheur du jour, assaisonnée à l’huile d’olive.', allergens: [], yieldPortions: 2, prepMinutes: 12, price: 11, menu: true, parts: [['Tomate', 250, 'g'], ['Carotte', 120, 'g'], ['Oignon jaune', 50, 'g'], [OIL_CURLY, 25, 'ml'], ['Sel fin', 5, 'g']] },
    { suffix: '1004', name: 'Poulet rôti fermier', category: 'Plats', description: 'Demi-poulet rôti, légumes de saison.', menuDescription: 'Poulet fermier rôti lentement, jus de cuisson.', allergens: [], yieldPortions: 4, prepMinutes: 20, price: 26, menu: true, parts: [['Poulet fermier', 800, 'g'], ['Carotte', 200, 'g'], ['Beurre doux', 60, 'g'], ['Oignon jaune', 100, 'g'], ['Sel fin', 10, 'g'], ['Poivre noir', 2, 'g']] },
    { suffix: '1005', name: 'Lasagnes maison', category: 'Plats', description: 'Lasagnes à la bolognaise et béchamel.', menuDescription: 'Gratinées au four, mozzarella fondante.', allergens: ['Lait'], yieldPortions: 4, prepMinutes: 30, price: 22.5, menu: true, parts: [['Bœuf haché', 500, 'g'], ['Tomate', 400, 'g'], ['Lait entier', 300, 'ml'], ['Beurre doux', 50, 'g'], ['Mozzarella', 200, 'g'], ['Poivre noir', 2, 'g'], ['Sel fin', 6, 'g']] },
    { suffix: '1006', name: 'Omelette du jardin', category: 'Plats', description: 'Omelette aux herbes et mozzarella.', menuDescription: 'Œufs fermiers, basilic et mozzarella.', allergens: ['Œuf', 'Lait'], yieldPortions: 1, prepMinutes: 10, price: 10.5, menu: true, parts: [['Œuf', 3, 'piece'], ['Mozzarella', 50, 'g'], ['Basilic frais', 5, 'g'], [OIL_CURLY, 15, 'ml']] },
    { suffix: '1007', name: 'Jus d’orange pressé', category: 'Boissons', description: 'Oranges pressées à la commande.', menuDescription: 'Pressé minute, sans sucre ajouté.', allergens: [], yieldPortions: 1, prepMinutes: 5, price: 5, menu: true, parts: [['Jus d’orange', 250, 'ml']] },
    { suffix: '1008', name: 'Eau minérale 1 L', category: 'Boissons', description: 'Bouteille d’eau minérale 1 L.', menuDescription: 'Servie fraîche.', allergens: [], yieldPortions: 1, prepMinutes: 1, price: 1.2, menu: true, parts: [['Eau minérale 1 L', 1, 'piece']] },
    { suffix: '1010', name: 'Sauce tomate maison', category: 'Atelier', description: 'Base de cuisine (atelier).', menuDescription: '', allergens: [], yieldPortions: 8, prepMinutes: 20, price: 0, menu: false, parts: [['Tomate', 2000, 'g'], ['Basilic frais', 12, 'g'], [OIL_CURLY, 60, 'ml'], ['Sel fin', 18, 'g']] },
    { suffix: '1011', name: 'Gaspacho de légumes', category: 'Atelier', description: 'Soupe froide (atelier).', menuDescription: '', allergens: [], yieldPortions: 6, prepMinutes: 15, price: 0, menu: false, parts: [['Tomate fraîche', 1200, 'g'], ['Oignon jaune', 120, 'g'], [OIL_CURLY, 40, 'ml'], ['Sel fin', 10, 'g']] },
    { suffix: '1020', name: 'Tarte fine du chef', category: 'Plats', description: 'Création en attente de validation.', menuDescription: '', allergens: ['Lait'], yieldPortions: 4, prepMinutes: 25, price: 18, menu: false, pending: true, parts: [['Tomate', 200, 'g'], ['Mozzarella', 150, 'g'], ['Beurre doux', 40, 'g']] },
  ];
  const recipeIds = new Map<string, string>();
  for (const spec of specs) {
    const _id = idFor(spec.suffix);
    recipeIds.set(spec.name, _id);
    if (await Recipe.exists({ _id })) continue;
    const parts = [];
    for (const [name, quantity, unit] of spec.parts) parts.push({ stockItemId: await ing(name), quantity, unit });
    await Recipe.create({
      _id, organizationId: orgId, name: spec.name, category: spec.category, description: spec.description,
      instructions: [], allergens: spec.allergens, yieldPortions: spec.yieldPortions, prepMinutes: spec.prepMinutes,
      sellingPriceTnd: spec.price, otherCostPerPortionTnd: null, ingredients: parts, menuEnabled: spec.menu,
      approvalStatus: spec.pending ? 'PENDING_APPROVAL' : 'APPROVED',
      approvalRequestedByMembershipId: spec.pending ? chef : null,
      approvalSubmittedAt: spec.pending ? daysAgo(2) : null,
      menuDescription: spec.menuDescription, imageUrl: null, extras: [], removals: [], archivedAt: null, version: 1,
    });
  }
  console.log(`· recettes : ${specs.length} créées (${specs.filter((s) => s.menu).length} au menu, 2 atelier, 1 en attente d'approbation)`);

  // ---------------------------------------------------------------- 6. campagnes de production
  const runs: Array<{ suffix: string; recipe: string; portions: number; factor: number; producedAt: Date }> = [
    { suffix: '3001', recipe: 'Sauce tomate maison', portions: 6, factor: 6 / 8, producedAt: daysAgo(2, 9) },
    { suffix: '3002', recipe: 'Gaspacho de légumes', portions: 4, factor: 4 / 6, producedAt: daysAgo(1, 10) },
  ];
  for (const run of runs) {
    const _id = idFor(run.suffix);
    if (await ProductionRun.exists({ _id })) continue;
    const recipe: any = await Recipe.findOne({ _id: idFor(specs.find((s) => s.name === run.recipe)!.suffix) }).lean();
    const lines = [];
    let materialCostTnd = 0;
    for (const line of recipe.ingredients) {
      const part: any = await IngredientModel.findOne({ _id: line.stockItemId, organizationId: orgId }).lean();
      const baseQty = line.unit === 'kg' ? line.quantity * 1000 : line.unit === 'l' ? line.quantity * 1000 : line.quantity;
      const quantity = Math.round(baseQty * run.factor * 1000) / 1000;
      const lots: any[] = (await mongoose.connection.db!.collection('stock_lots').find({ organizationId: orgId, ingredientId: String(part._id), status: 'ACTIVE' }).toArray()).filter((lot: any) => parseFloat(String(lot.remainingQty)) > 0);
      const total = lots.reduce((sum, lot) => sum + Number(lot.remainingQty), 0);
      const unitCostTnd = total ? lots.reduce((sum, lot) => sum + Number(lot.remainingQty) * Number(lot.unitCost ?? 0), 0) / total : 0;
      const lineCostTnd = Math.round(quantity * unitCostTnd * 1000) / 1000;
      materialCostTnd += lineCostTnd;
      lines.push({ stockItemId: String(part._id), name: part.name, quantity, unit: 'g', unitCostTnd, lineCostTnd });
    }
    await inStockTransaction(async (session) => {
      for (const line of lines) {
        await applyStockDelta({ organizationId: orgId, stockItemId: line.stockItemId, delta: -line.quantity, kind: 'PRODUCTION', sourceId: _id, membershipId: chef, note: `Production · ${recipe.name}`, session });
      }
      await ProductionRun.create([{
        _id, organizationId: orgId, recipeId: String(recipe._id), recipeName: recipe.name, portions: run.portions,
        idempotencyKey: `seed-production-${run.suffix}`, ingredients: lines, materialCostTnd: Math.round(materialCostTnd * 1000) / 1000,
        recordedByMembershipId: chef, note: 'Campagne de démonstration', producedAt: run.producedAt,
      }], { session });
    });
  }
  console.log(`· production : ${runs.length} campagnes enregistrées (sorties de stock + coûts matière)`);

  // ---------------------------------------------------------------- 7. commandes
  const menuRecipes: any[] = await Recipe.find({ organizationId: orgId, menuEnabled: true, archivedAt: null }).lean();
  const byName = (name: string) => {
    const row = menuRecipes.find((r) => r.name === name);
    if (!row) throw new Error(`Recette de menu « ${name} » introuvable.`);
    return row;
  };
  type OrderSpec = {
    suffix: string; offset: number; dailyNumber: number; channel: 'TABLE' | 'COUNTER' | 'PICKUP' | 'DELIVERY';
    status: 'PENDING' | 'IN_PREPARATION' | 'READY' | 'OUT_FOR_DELIVERY' | 'COMPLETED' | 'CANCELLED_BEFORE_PREPARATION';
    paid: boolean; customerName?: string; customerPhone?: string; tableLabel?: string; delivery?: boolean; cancelReason?: string;
    parts: Array<[string, number]>; minutesAgoTotal: number; fee?: number;
  };
  const today: OrderSpec[] = [
    { suffix: '4001', offset: 0, dailyNumber: 1, channel: 'COUNTER', status: 'COMPLETED', paid: true, tableLabel: 'Comptoir', parts: [['Jus d’orange pressé', 1], ['Omelette du jardin', 1]], minutesAgoTotal: 240 },
    { suffix: '4002', offset: 0, dailyNumber: 2, channel: 'TABLE', status: 'IN_PREPARATION', paid: false, tableLabel: 'Table 6', parts: [['Poulet rôti fermier', 2], ['Salade croquante', 1]], minutesAgoTotal: 35 },
    { suffix: '4003', offset: 0, dailyNumber: 3, channel: 'PICKUP', status: 'PENDING', paid: false, customerName: 'Ines Gharbi', customerPhone: '+216 22 333 444', parts: [['Lasagnes maison', 1]], minutesAgoTotal: 6 },
    { suffix: '4004', offset: 0, dailyNumber: 4, channel: 'COUNTER', status: 'READY', paid: true, tableLabel: 'Comptoir', parts: [['Bruschetta crétoise', 1], ['Eau minérale 1 L', 1]], minutesAgoTotal: 25 },
    { suffix: '4005', offset: 0, dailyNumber: 5, channel: 'DELIVERY', status: 'OUT_FOR_DELIVERY', paid: true, customerName: 'Karim Ben Salah', customerPhone: '+216 98 765 432', delivery: true, parts: [['Poulet rôti fermier', 1], ['Soupe du jour', 1]], minutesAgoTotal: 55, fee: 3 },
    { suffix: '4006', offset: 0, dailyNumber: 6, channel: 'TABLE', status: 'CANCELLED_BEFORE_PREPARATION', paid: false, tableLabel: 'Table 2', cancelReason: 'Client parti avant le début de préparation.', parts: [['Salade croquante', 1]], minutesAgoTotal: 90 },
  ];
  const yesterday: OrderSpec[] = [
    { suffix: '4011', offset: 1, dailyNumber: 1, channel: 'TABLE', status: 'COMPLETED', paid: true, tableLabel: 'Table 4', parts: [['Lasagnes maison', 2], ['Jus d’orange pressé', 2]], minutesAgoTotal: 1500 },
    { suffix: '4012', offset: 1, dailyNumber: 2, channel: 'DELIVERY', status: 'COMPLETED', paid: true, customerName: 'Sarra Trabelsi', customerPhone: '+216 55 112 233', delivery: true, parts: [['Poulet rôti fermier', 1], ['Eau minérale 1 L', 1]], minutesAgoTotal: 1400, fee: 3 },
    { suffix: '4013', offset: 1, dailyNumber: 3, channel: 'COUNTER', status: 'COMPLETED', paid: true, tableLabel: 'Comptoir', parts: [['Bruschetta crétoise', 2]], minutesAgoTotal: 1300 },
  ];
  const statusFlow: Record<string, Array<{ toStatus: string; action: string; actorRole: string }>> = {
    PENDING: [{ toStatus: 'PENDING', action: 'Commande créée', actorRole: 'CUSTOMER' }],
    IN_PREPARATION: [{ toStatus: 'PENDING', action: 'Commande créée', actorRole: 'CUSTOMER' }, { toStatus: 'ACCEPTED', action: 'Acceptée au comptoir', actorRole: 'CAISSIER' }, { toStatus: 'IN_PREPARATION', action: 'Prise en cuisine', actorRole: 'CHEF' }],
    READY: [{ toStatus: 'PENDING', action: 'Commande créée', actorRole: 'CUSTOMER' }, { toStatus: 'ACCEPTED', action: 'Acceptée au comptoir', actorRole: 'CAISSIER' }, { toStatus: 'IN_PREPARATION', action: 'Prise en cuisine', actorRole: 'CHEF' }, { toStatus: 'READY', action: 'Prête au comptoir', actorRole: 'CHEF' }],
    OUT_FOR_DELIVERY: [{ toStatus: 'PENDING', action: 'Commande créée', actorRole: 'CUSTOMER' }, { toStatus: 'ACCEPTED', action: 'Acceptée', actorRole: 'CAISSIER' }, { toStatus: 'IN_PREPARATION', action: 'Prise en cuisine', actorRole: 'CHEF' }, { toStatus: 'READY', action: 'Prête', actorRole: 'CHEF' }, { toStatus: 'OUT_FOR_DELIVERY', action: 'Partie en livraison', actorRole: 'LIVREUR' }],
    COMPLETED: [{ toStatus: 'PENDING', action: 'Commande créée', actorRole: 'CUSTOMER' }, { toStatus: 'ACCEPTED', action: 'Acceptée', actorRole: 'CAISSIER' }, { toStatus: 'IN_PREPARATION', action: 'Prise en cuisine', actorRole: 'CHEF' }, { toStatus: 'READY', action: 'Prête', actorRole: 'CHEF' }, { toStatus: 'COMPLETED', action: 'Commande terminée', actorRole: 'CAISSIER' }],
    CANCELLED_BEFORE_PREPARATION: [{ toStatus: 'PENDING', action: 'Commande créée', actorRole: 'CUSTOMER' }, { toStatus: 'CANCELLED_BEFORE_PREPARATION', action: 'Annulée avant préparation', actorRole: 'PATRON' }],
  };
  const roleMember: Record<string, string> = { CUSTOMER: null as never, CAISSIER: caissier, CHEF: chef, LIVREUR: livreur, PATRON: patron };
  let ordersCreated = 0;
  for (const spec of [...yesterday, ...today]) {
    const _id = idFor(spec.suffix);
    if (await OrderModel.exists({ _id })) continue;
    const businessDate = businessDateOf(spec.offset, timezone);
    const created = new Date(Date.now() - spec.minutesAgoTotal * 60_000);
    const lines = [];
    let subtotal = 0;
    for (const [name, quantity] of spec.parts) {
      const recipe = byName(name);
      const unitPrice = Number(recipe.sellingPriceTnd);
      const lineTotal = Math.round(unitPrice * quantity * 1000) / 1000;
      subtotal += lineTotal;
      const lineStatus = ['COMPLETED', 'READY', 'OUT_FOR_DELIVERY'].includes(spec.status) ? 'DONE' : spec.status === 'IN_PREPARATION' ? 'IN_PROGRESS' : spec.status.startsWith('CANCELLED') ? 'CANCELLED' : 'TODO';
      lines.push({ _id: randomUUID(), dishId: String(recipe._id), dishNameSnapshot: recipe.name, unitPrice, quantity, lineTotal, status: lineStatus, options: [], notes: null });
    }
    subtotal = Math.round(subtotal * 1000) / 1000;
    const deliveryFee = spec.fee ?? 0;
    const total = Math.round((subtotal + deliveryFee) * 1000) / 1000;
    const flow = statusFlow[spec.status];
    const events = flow.map((step, index) => ({
      fromStatus: index === 0 ? null : flow[index - 1].toStatus,
      toStatus: step.toStatus,
      action: step.action,
      actorMembershipId: roleMember[step.actorRole] ?? null,
      actorRole: step.actorRole,
      reason: spec.cancelReason && step.toStatus.startsWith('CANCELLED') ? spec.cancelReason : null,
      createdAt: new Date(created.getTime() + index * 7 * 60_000),
    }));
    const doneAt = new Date(created.getTime() + (flow.length - 1) * 7 * 60_000);
    const statusTimes: Record<string, Date | null> = { acceptedAt: null, readyAt: null, completedAt: null };
    if (flow.some((s) => s.toStatus === 'ACCEPTED')) statusTimes.acceptedAt = new Date(created.getTime() + 7 * 60_000);
    if (flow.some((s) => s.toStatus === 'READY' || s.toStatus === 'OUT_FOR_DELIVERY' || s.toStatus === 'COMPLETED')) statusTimes.readyAt = new Date(created.getTime() + (flow.length - 2) * 7 * 60_000);
    if (flow.some((s) => s.toStatus === 'COMPLETED')) statusTimes.completedAt = doneAt;
    await OrderModel.create({
      _id, organizationId: orgId, channel: spec.channel, status: spec.status,
      paymentStatus: spec.paid ? 'PAID' : 'DUE', businessDate, dailyNumber: spec.dailyNumber,
      subtotal, deliveryFee, total, currency: 'TND',
      customerName: spec.customerName ?? null, customerPhone: spec.customerPhone ?? null, tableLabel: spec.tableLabel ?? null,
      desiredTime: null, lines, events,
      payments: spec.paid ? [{ _id: randomUUID(), amount: total, cashReceived: total, changeReturned: 0, method: 'CASH', reversesPaymentId: null, reason: null, recordedByMembershipId: caissier, createdAt: doneAt }] : [],
      incidents: [], delivery: spec.delivery ? { address: '14 rue de la Marsa, La Marsa', zone: 'Littoral', contactPhone: spec.customerPhone ?? null, status: spec.status === 'OUT_FOR_DELIVERY' ? 'PICKED_UP' : 'DELIVERED', driverMembershipId: livreur } : null,
      ...statusTimes,
      cancelReason: spec.cancelReason ?? null, idempotencyKey: `seed-order-${spec.suffix}`,
      trackingToken: randomBytes(16).toString('hex'), pickupCodeHash: null,
      estimatedPreparationMinutes: 18, estimateSource: 'STANDARD', version: 1,
      createdAt: created, updatedAt: doneAt,
    });
    const counterId = `${orgId}:${businessDate}`;
    await OrderCounterModel.updateOne({ organizationId: orgId, businessDate }, { $setOnInsert: { _id: counterId }, $max: { sequence: spec.dailyNumber } }, { upsert: true });
    ordersCreated++;
  }
  console.log(`· commandes : ${ordersCreated} créées (hier + aujourd'hui, tous états)`);

  // ---------------------------------------------------------------- 8. finances
  const financeRows: Array<{ suffix: string; kind: string; label: string; party: string; category: string; amount: number; method: 'CASH' | 'TRANSFER'; daysBack: number }> = [
    { suffix: '5001', kind: 'EXPENSE', label: 'Loyer octobre', party: 'Résidence El Manar', category: 'Loyer', amount: 1800, method: 'TRANSFER', daysBack: 12 },
    { suffix: '5002', kind: 'EXPENSE', label: 'Électricité STEG', party: 'STEG', category: 'Énergie', amount: 432.5, method: 'TRANSFER', daysBack: 9 },
    { suffix: '5003', kind: 'EXPENSE', label: 'Gaz propane', party: 'Gaz Plus', category: 'Énergie', amount: 180, method: 'CASH', daysBack: 7 },
    { suffix: '5004', kind: 'EXPENSE', label: 'Salaires équipe', party: 'Salaires', category: 'Personnel', amount: 3200, method: 'TRANSFER', daysBack: 5 },
    { suffix: '5005', kind: 'EXPENSE', label: 'Maintenance du four', party: 'Frigotech', category: 'Maintenance', amount: 260, method: 'CASH', daysBack: 3 },
    { suffix: '5006', kind: 'CASH_IN', label: 'Recette terrasse (semaine)', party: 'Caisse', category: 'Recette', amount: 450, method: 'CASH', daysBack: 4 },
    { suffix: '5007', kind: 'CASH_IN', label: 'Vente au marché du Bardo', party: 'Marché du Bardo', category: 'Recette', amount: 280, method: 'CASH', daysBack: 2 },
  ];
  let financeCreated = 0;
  for (const row of financeRows) {
    const _id = idFor(row.suffix);
    if (await FinanceEntryModel.exists({ _id })) continue;
    const createdAt = daysAgo(row.daysBack, 11);
    await FinanceEntryModel.create({
      _id, organizationId: orgId, idempotencyKey: `seed-finance-${row.suffix}`, kind: row.kind, label: row.label,
      party: row.party, category: row.category, reference: `FIN-2026-${row.suffix.slice(-3)}`,
      amount: row.amount, currency: 'TND', decimals: 3, paid: row.amount,
      payments: [{ _id: randomUUID(), amount: row.amount, method: row.method, createdAt, actorId: patron }],
      createdBy: patron, sourceType: 'MANUAL', sourceId: null, version: 1, createdAt, updatedAt: createdAt,
    });
    financeCreated++;
  }
  if (financeCreated) console.log(`· finances : ${financeCreated} écritures (charges + recettes)`);

  // ---------------------------------------------------------------- 9. scans IA (images + modèles 3D)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const glb = () => {
    const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scenes: [{ nodes: [] }], scene: 0 }), 'utf8');
    const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4 || 4, 0x20)]);
    const head = Buffer.alloc(12);
    head.write('glTF', 0, 'ascii');
    head.writeUInt32LE(2, 4);
    head.writeUInt32LE(12 + 8 + padded.length, 8);
    const chunk = Buffer.alloc(8);
    chunk.writeUInt32LE(padded.length, 0);
    chunk.writeUInt32LE(0x4e4f534a, 4);
    return Buffer.concat([head, chunk, padded]);
  };
  const scans: Array<{ suffix: string; recipe: string; model: boolean }> = [
    { suffix: '6001', recipe: 'Bruschetta crétoise', model: true },
    { suffix: '6002', recipe: 'Poulet rôti fermier', model: false },
    { suffix: '6003', recipe: 'Lasagnes maison', model: true },
  ];
  for (const scan of scans) {
    const recipeId = recipeIds.get(scan.recipe)!;
    if (!(await DishImage.exists({ organizationId: orgId, recipeId }))) {
      await DishImage.create({ _id: idFor(scan.suffix), organizationId: orgId, recipeId, contentType: 'image/png', data: png });
    }
    if (scan.model && !(await DishModel.exists({ recipeId }))) {
      await DishModel.create({ _id: idFor(`7${scan.suffix.slice(1)}`), organizationId: orgId, recipeId, contentType: 'model/gltf-binary', data: glb() });
    }
  }
  console.log(`· scans IA : ${scans.length} images + ${scans.filter((s) => s.model).length} modèles 3D`);

  // ---------------------------------------------------------------- récapitulatif
  const collections = ['ingredients', 'stock_lots', 'stock_movements', 'stock_alerts', 'recipes', 'production_runs', 'orders', 'order_counters', 'finance_entries', 'tax_settings', 'supplier_products', 'organizations', 'purchase_requests', 'dish_images', 'dish_models', 'users', 'memberships'];
  console.log('\n=== état final ===');
  for (const name of collections) console.log(`  ${name.padEnd(18)} : ${await mongoose.connection.db!.collection(name).countDocuments()}`);
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error('seed-all en échec :', error);
  process.exit(1);
});
