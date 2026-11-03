/** Add six clearly synthetic orders to Le Jasmin's current business day. */
import { randomBytes, randomUUID } from 'node:crypto';
import { loadEnvConfig } from '@next/env';
import mongoose from 'mongoose';
import { loadEnv } from '../src/lib/env';
import { OrderCounterModel, OrderModel } from '../src/models/order';
import { OrganizationModel } from '../src/models/organization';
import { MembershipModel } from '../src/models/membership';

loadEnvConfig(process.cwd());

const fixtures = [
  { status: 'PENDING', channel: 'PICKUP', name: 'Client démo 01', dish: 'Couscous aux légumes', price: 18, quantity: 1, minutesAgo: 5, paid: false },
  { status: 'ACCEPTED', channel: 'TABLE', name: 'Client démo 02', table: 'Table 4', dish: 'Ojja merguez', price: 22, quantity: 2, minutesAgo: 18, paid: false },
  { status: 'IN_PREPARATION', channel: 'COUNTER', name: 'Client démo 03', dish: 'Sandwich tunisien', price: 12, quantity: 1, minutesAgo: 28, paid: true },
  { status: 'READY', channel: 'TABLE', name: 'Client démo 04', table: 'Table 2', dish: 'Salade méchouia', price: 14, quantity: 1, minutesAgo: 36, paid: true },
  { status: 'OUT_FOR_DELIVERY', channel: 'DELIVERY', name: 'Client démo 05', dish: 'Plat du jour', price: 25, quantity: 1, minutesAgo: 48, paid: true },
  { status: 'COMPLETED', channel: 'COUNTER', name: 'Client démo 06', dish: 'Thé à la menthe', price: 4, quantity: 2, minutesAgo: 95, paid: true },
] as const;

async function main() {
  const uri = loadEnv().mongo.uri;
  const parsed = new URL(uri);
  const databaseName = parsed.pathname.replace(/^\//, '');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) || !databaseName.startsWith('restostock_main')) {
    throw new Error('Seed de démonstration limité à une base locale restostock_main*. Vérifiez le .env.');
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  try {
    const organization = await OrganizationModel.findOne({ name: 'Le Jasmin', type: 'RESTAURANT', status: 'ACTIVE' }).lean();
    if (!organization) throw new Error('Restaurant Le Jasmin introuvable dans la base active.');
    const organizationId = String(organization._id);
    const memberships = await MembershipModel.find({ organizationId, status: 'ACTIVE' }).lean();
    const membershipId = (role: string) => {
      const membership = memberships.find((row) => row.role === role);
      if (!membership) throw new Error(`Rôle actif manquant : ${role}.`);
      return String(membership._id);
    };
    const cashier = membershipId('CAISSIER');
    const chef = membershipId('CHEF');
    const driver = membershipId('LIVREUR');
    const settings = await mongoose.connection.db!.collection('restaurant_settings').findOne({ _id: organizationId });
    const timeZone = String(settings?.timezone ?? 'Africa/Tunis');
    const businessDate = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
    const existingToday = await OrderModel.find({ organizationId, businessDate }).select('dailyNumber').lean();
    let nextNumber = Math.max(0, ...existingToday.map((row) => Number(row.dailyNumber) || 0));
    let created = 0;

    for (const [index, fixture] of fixtures.entries()) {
      const idempotencyKey = `demo-order-${businessDate.replaceAll('-', '')}-${String(index + 1).padStart(2, '0')}`;
      if (await OrderModel.exists({ organizationId, idempotencyKey })) continue;

      const createdAt = new Date(Date.now() - fixture.minutesAgo * 60_000);
      const paid = fixture.paid;
      const total = fixture.price * fixture.quantity;
      const cashierEvent = { role: 'CAISSIER', actor: cashier };
      const chefEvent = { role: 'CHEF', actor: chef };
      const driverEvent = { role: 'LIVREUR', actor: driver };
      const steps = [
        { to: 'PENDING', action: 'Commande de démonstration créée', ...{ role: 'CUSTOMER', actor: null } },
        ...(['ACCEPTED', 'IN_PREPARATION', 'READY', 'OUT_FOR_DELIVERY', 'COMPLETED'].includes(fixture.status)
          ? [{ to: 'ACCEPTED', action: 'Commande acceptée', ...cashierEvent }] : []),
        ...(['IN_PREPARATION', 'READY', 'OUT_FOR_DELIVERY', 'COMPLETED'].includes(fixture.status)
          ? [{ to: 'IN_PREPARATION', action: 'Préparation commencée', ...chefEvent }] : []),
        ...(['READY', 'OUT_FOR_DELIVERY', 'COMPLETED'].includes(fixture.status)
          ? [{ to: 'READY', action: 'Commande prête', ...chefEvent }] : []),
        ...(fixture.status === 'OUT_FOR_DELIVERY'
          ? [{ to: 'OUT_FOR_DELIVERY', action: 'Commande partie en livraison', ...driverEvent }] : []),
        ...(fixture.status === 'COMPLETED'
          ? [{ to: 'COMPLETED', action: 'Commande terminée', ...cashierEvent }] : []),
      ];
      const events = steps.map((step, stepIndex) => ({
        fromStatus: stepIndex ? steps[stepIndex - 1].to : null,
        toStatus: step.to,
        action: step.action,
        actorMembershipId: step.actor,
        actorRole: step.role,
        reason: null,
        createdAt: new Date(createdAt.getTime() + stepIndex * 5 * 60_000),
      }));
      const acceptedAt = steps.some((step) => step.to === 'ACCEPTED') ? new Date(createdAt.getTime() + 5 * 60_000) : null;
      const prepAt = steps.some((step) => step.to === 'IN_PREPARATION') ? new Date(createdAt.getTime() + 10 * 60_000) : null;
      const readyAt = steps.some((step) => step.to === 'READY') ? new Date(createdAt.getTime() + 15 * 60_000) : null;
      const completedAt = fixture.status === 'COMPLETED' ? new Date(createdAt.getTime() + 20 * 60_000) : null;
      const finalAt = completedAt ?? readyAt ?? prepAt ?? acceptedAt ?? createdAt;

      await OrderModel.create({
        _id: randomUUID(), organizationId, channel: fixture.channel, status: fixture.status,
        paymentStatus: paid ? 'PAID' : 'DUE', businessDate, dailyNumber: ++nextNumber,
        subtotal: total, deliveryFee: 0, total, currency: 'TND',
        customerName: fixture.name, customerPhone: `+216 00 000 00${index + 1}`,
        tableLabel: 'table' in fixture ? fixture.table : null, desiredTime: null,
        lines: [{
          _id: randomUUID(), dishId: `demo-dish-${index + 1}`, dishNameSnapshot: fixture.dish,
          unitPrice: fixture.price, quantity: fixture.quantity, lineTotal: total,
          status: ['READY', 'OUT_FOR_DELIVERY', 'COMPLETED'].includes(fixture.status)
            ? 'DONE' : fixture.status === 'IN_PREPARATION' ? 'IN_PROGRESS' : 'TODO',
          options: [], notes: 'Exemple de démonstration',
        }],
        events,
        payments: paid ? [{
          _id: randomUUID(), amount: total, cashReceived: total, changeReturned: 0, method: 'CASH',
          reversesPaymentId: null, reason: null, recordedByMembershipId: cashier, createdAt: finalAt,
        }] : [],
        incidents: [],
        delivery: fixture.status === 'OUT_FOR_DELIVERY' ? {
          address: 'Adresse de démonstration', zone: 'Tunis', contactPhone: `+216 00 000 00${index + 1}`,
          status: 'PICKED_UP', driverMembershipId: driver,
        } : null,
        acceptedAt, readyAt, completedAt, cancelReason: null, idempotencyKey,
        trackingToken: randomBytes(24).toString('base64url'), pickupCodeHash: null,
        estimatedPreparationMinutes: 20, estimateSource: 'STANDARD', version: 1,
        createdAt, updatedAt: finalAt,
      });
      created++;
    }

    await OrderCounterModel.updateOne(
      { organizationId, businessDate },
      { $setOnInsert: { _id: randomUUID() }, $max: { sequence: nextNumber } },
      { upsert: true },
    );
    console.log(JSON.stringify({ restaurant: organization.name, businessDate, created, totalExamples: fixtures.length }));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Échec du seed de commandes.');
  process.exitCode = 1;
});
