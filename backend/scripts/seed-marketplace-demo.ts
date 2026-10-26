import { loadEnvConfig } from '@next/env';
import mongoose from 'mongoose';
import { loadEnv } from '../src/lib/env';
import { OrganizationModel } from '../src/models/organization';
import { PurchaseRequest, SupplierProduct } from '../src/models/marketplace';
import { inStockTransaction, recordAcceptedPurchaseItems } from '../src/services/production-stock';

loadEnvConfig(process.cwd());

const fixtures = [
  { suffix: '001', status: 'PENDING_APPROVAL', supplier: 'Fromagerie du Cap Bon', product: 'Fromage', quantity: 2, received: 0, accepted: 0 },
  { suffix: '002', status: 'SENT_TO_SUPPLIER', supplier: 'Marché Central Tunis', product: 'Tomate', quantity: 3, received: 0, accepted: 0 },
  { suffix: '003', status: 'ACCEPTED', supplier: 'Marché Central Tunis', product: 'Œuf', quantity: 30, received: 0, accepted: 0 },
  { suffix: '004', status: 'PREPARING', supplier: 'Fromagerie du Cap Bon', product: 'Fromage', quantity: 1, received: 0, accepted: 0 },
  { suffix: '005', status: 'SHIPPED', supplier: 'Marché Central Tunis', product: 'Huile d’olive', quantity: 2, received: 0, accepted: 0 },
  { suffix: '006', status: 'PARTIALLY_RECEIVED', supplier: 'Marché Central Tunis', product: 'Huile d’olive', quantity: 2, received: 1, accepted: 1 },
  { suffix: '007', status: 'RECEIVED', supplier: 'Marché Central Tunis', product: 'Tomate', quantity: 4, received: 4, accepted: 4 },
  { suffix: '008', status: 'REJECTED', supplier: 'Fromagerie du Cap Bon', product: 'Fromage', quantity: 3, received: 0, accepted: 0 },
] as const;

const FIXTURE_NAMESPACE = 'd0000000-0000-4000-8000-';
const idFor = (suffix: string) => `${FIXTURE_NAMESPACE}${suffix.padStart(12, '0')}`;
const ago = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

async function main() {
  await mongoose.connect(loadEnv().mongo.uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const buyer: any = await OrganizationModel.findOne({ name: 'Le Jasmin', type: 'RESTAURANT', status: 'ACTIVE' }).lean();
    if (!buyer) throw new Error('Restaurant de démonstration « Le Jasmin » introuvable.');
    const suppliers: any[] = await OrganizationModel.find({ type: 'SUPPLIER', status: 'ACTIVE' }).lean();
    const supplierByName = new Map(suppliers.map((supplier) => [supplier.name, supplier]));
    const products: any[] = await SupplierProduct.find({}).lean();
    const productByKey = new Map(products.map((product) => [`${String(product.supplierOrganizationId)}:${product.name}`, product]));
    const seeded: Array<{ id: string; receiptId?: string; productId?: string; productName?: string; quantity?: number; unit?: string; unitCostTnd?: number }> = [];
    const fixtureActor = 'd0000000-0000-4000-8000-000000000099';

    for (const fixture of fixtures) {
      const supplier: any = supplierByName.get(fixture.supplier);
      if (!supplier) throw new Error(`Fournisseur de démonstration « ${fixture.supplier} » introuvable.`);
      const product: any = productByKey.get(`${String(supplier._id)}:${fixture.product}`);
      if (!product) throw new Error(`Produit de démonstration « ${fixture.product} » introuvable chez ${fixture.supplier}.`);
      const purchaseId = idFor(fixture.suffix);
      const lineId = idFor(`1${fixture.suffix}`);
      const receiptId = idFor(`2${fixture.suffix}`);
      const createdAt = ago(fixture.status === 'PENDING_APPROVAL' ? 0 : Number(fixture.suffix));
      const exists = await PurchaseRequest.exists({ _id: purchaseId });
      if (!exists) {
        const totalTnd = Math.round(fixture.quantity * Number(product.priceTnd) * 1000) / 1000;
        const events: any[] = [{ fromStatus: null, toStatus: 'PENDING_APPROVAL', action: 'created', actorMembershipId: fixtureActor, actorRole: 'PATRON', createdAt }];
        if (fixture.status !== 'PENDING_APPROVAL') {
          events.push({ fromStatus: 'PENDING_APPROVAL', toStatus: fixture.status, action: 'demo-seed', actorMembershipId: fixtureActor, actorRole: fixture.status === 'SENT_TO_SUPPLIER' || fixture.status === 'REJECTED' ? 'PATRON' : 'FOURNISSEUR', reason: 'Jeu de démonstration Marketplace', createdAt: ago(Math.max(0, Number(fixture.suffix) - 1)) });
        }
        const receipts = fixture.received > 0 ? [{
          receiptId,
          receivedByMembershipId: fixtureActor,
          receivedAt: ago(1),
          lines: [{ productId: String(product._id), productName: product.name, quantityReceived: fixture.received, quantityAccepted: fixture.accepted, discrepancy: 'NONE', note: 'Réception du jeu de démonstration' }],
        }] : [];
        const payments = fixture.status === 'RECEIVED' ? [{
          _id: idFor('3007'), amountTnd: Math.min(5, totalTnd), method: 'TRANSFER', recordedByMembershipId: fixtureActor,
          recordedAt: ago(1), cancelledAt: null, cancelledByMembershipId: null, cancellationReason: null,
        }] : [];
        await PurchaseRequest.create({
          _id: purchaseId,
          buyerOrganizationId: String(buyer._id),
          sellerOrganizationId: String(supplier._id),
          status: fixture.status,
          lines: [{ _id: lineId, productId: String(product._id), productName: product.name, unit: product.unit, unitPriceTnd: product.priceTnd, quantity: fixture.quantity, receivedQuantity: fixture.received, acceptedQuantity: fixture.accepted, cancelledQuantity: 0 }],
          totalTnd,
          requestedByMembershipId: fixtureActor,
          approvedByMembershipId: fixture.status === 'PENDING_APPROVAL' ? null : fixtureActor,
          rejectionReason: fixture.status === 'REJECTED' ? 'Produit non disponible pour cette démonstration.' : null,
          events,
          receipts,
          payments,
          version: 1,
          createdAt,
          updatedAt: createdAt,
        });
      }
      if (fixture.received > 0 && fixture.accepted > 0) {
        seeded.push({ id: purchaseId, receiptId, productId: String(product._id), productName: product.name, quantity: fixture.accepted, unit: product.unit, unitCostTnd: product.priceTnd });
      } else seeded.push({ id: purchaseId });
    }

    const receivedFixtures = seeded.filter((item): item is typeof item & { receiptId: string; productId: string; productName: string; quantity: number; unit: string; unitCostTnd: number } => Boolean(item.receiptId && item.productId && item.productName && item.quantity && item.unit && item.unitCostTnd));
    await inStockTransaction(async (session) => {
      for (const receipt of receivedFixtures) {
        await recordAcceptedPurchaseItems({
          organizationId: String(buyer._id),
          receiptId: receipt.receiptId,
          membershipId: fixtureActor,
          items: [{ productId: receipt.productId, productName: receipt.productName, unit: receipt.unit, quantity: receipt.quantity, unitCostTnd: receipt.unitCostTnd }],
          session,
        });
      }
    });

    const summary: Record<string, number> = {};
    for (const fixture of fixtures) summary[fixture.status] = (summary[fixture.status] ?? 0) + 1;
    console.log(JSON.stringify({ fixtures: seeded.length, statuses: summary, receivedStockEntries: receivedFixtures.length, ids: seeded.map((item) => item.id) }));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : 'Seed Marketplace échoué.'); process.exitCode = 1; });
