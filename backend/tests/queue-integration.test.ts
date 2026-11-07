import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import type { NextRequest } from 'next/server';
import { QueueCounterModel, QueueEntryModel, QueueNotificationLogModel, QueueSettingsModel } from '../src/models/queue';
import { RestaurantTableModel } from '../src/models/restaurant-table';
import { OrganizationModel } from '../src/models/organization';
import { UserModel } from '../src/models/user';
import { AuditLogModel } from '../src/models/audit-log';
import { Permission, resolvePermissions } from '../src/lib/permissions';
import type { AuthContext, OrganizationAuthContext } from '../src/lib/auth-context';
import { connectDb } from '../src/lib/db';
import {
  clientQueueEntry,
  clientQueueHistory,
  createQueueTable,
  joinQueue,
  leaveQueueByToken,
  listQueue,
  markQueueAbsent,
  publicQueueDisplay,
  setQueueTableState,
  updateQueueSettings,
  callQueueEntry,
  removeQueueEntry,
  seatQueueEntry,
  updateQueueTable,
} from '../src/services/queue';
import { JoinQueueDto } from '../src/dto/queue.dto';

const testUri = process.env.QUEUE_TEST_MONGODB_URI;
const request = { headers: new Headers() } as NextRequest;
const code = async (promise: Promise<unknown>) => {
  try { await promise; return null; }
  catch (error) { return (error as { code?: string }).code ?? (error as Error).message; }
};

test('intégration file: inscription, accès client, rôles, tables, suspension et expiration', { skip: !testUri }, async () => {
  const uri = new URL(testUri!);
  assert.equal(uri.protocol, 'mongodb:');
  assert.equal(uri.host, '127.0.0.1:27018', 'utiliser la base locale dédiée sur le port de test 27018');
  assert.equal(uri.searchParams.get('replicaSet'), 'rsTest', 'le replica set de test doit être rsTest');
  assert.equal(uri.pathname.replace(/^\//, ''), 'restostock_queue_test', 'ne jamais lancer le test contre la base de développement');

  process.env.MONGODB_URI = testUri!;
  process.env.FRONTEND_ORIGIN ??= 'http://localhost:3000';
  await connectDb();
  const orgId = randomUUID();
  const otherOrgId = randomUUID();
  const slug = `queue-test-${randomUUID().slice(0, 8)}`;
  const otherSlug = `${slug}-other`;
  const clientId = randomUUID();
  const otherClientId = randomUUID();
  const baseContext = (organizationId: string, role: 'PATRON' | 'CAISSIER' | 'CHEF'): OrganizationAuthContext => ({
    sessionId: randomUUID(), userId: randomUUID(), email: `${role.toLowerCase()}@test.invalid`, firstName: role, lastName: 'Test',
    isPlatformAdmin: false, mustChangePassword: false, accountType: 'STAFF', role,
    membershipId: randomUUID(), organizationId, organizationName: 'Restaurant de test', organizationType: 'RESTAURANT',
    permissions: resolvePermissions(role),
  });
  const patron = baseContext(orgId, 'PATRON');
  const cashier = baseContext(orgId, 'CAISSIER');
  const chef = baseContext(orgId, 'CHEF');
  const clientContext = (userId: string): AuthContext => ({
    sessionId: randomUUID(), userId, email: `${userId}@test.invalid`, firstName: 'Client', lastName: 'Test',
    isPlatformAdmin: false, mustChangePassword: false, accountType: 'CLIENT', role: null,
    membershipId: null, organizationId: null, organizationName: null, organizationType: null, permissions: [],
  });

  try {
    await Promise.all([
      OrganizationModel.init(), UserModel.init(), RestaurantTableModel.init(), QueueEntryModel.init(),
      QueueCounterModel.init(), QueueSettingsModel.init(), QueueNotificationLogModel.init(), AuditLogModel.init(),
    ]);
    await OrganizationModel.create([
      { _id: orgId, type: 'RESTAURANT', name: 'Restaurant de test', status: 'ACTIVE', slug },
      { _id: otherOrgId, type: 'RESTAURANT', name: 'Autre restaurant de test', status: 'ACTIVE', slug: otherSlug },
    ]);
    await UserModel.create([
      { _id: clientId, email: `${clientId}@test.invalid`, passwordHash: 'x'.repeat(60), firstName: 'Client', lastName: 'Lié', phone: '+216 20 000 001', accountType: 'CLIENT' },
      { _id: otherClientId, email: `${otherClientId}@test.invalid`, passwordHash: 'x'.repeat(60), firstName: 'Autre', lastName: 'Client', phone: '+216 20 000 002', accountType: 'CLIENT' },
    ]);

    const small = await createQueueTable(patron, { label: 'Table test 2', capacity: 2 }, request);
    const large = await createQueueTable(patron, { label: 'Table test 6', capacity: 6 }, request);
    assert.equal(await code(updateQueueTable(cashier, large.id, { capacity: 7 }, request)), 'FORBIDDEN', 'le caissier ne modifie pas la capacité');
    const now = new Date('2026-11-03T14:00:00.000Z');
    const anonymous = await joinQueue(slug, { name: 'Visiteur anonyme', partySize: 2 } as JoinQueueDto, null, now);
    const linked = await joinQueue(slug, { name: 'Client Lié', partySize: 4, phone: '+216 20 000 001' } as JoinQueueDto, clientId, now);
    const otherLinked = await joinQueue(slug, { name: 'Autre Client', partySize: 3, phone: '+216 20 000 002' } as JoinQueueDto, otherClientId, now);
    assert.deepEqual([anonymous.dailyNumber, linked.dailyNumber, otherLinked.dailyNumber], [1, 2, 3]);
    assert.equal((await clientQueueHistory(clientContext(clientId))).items.length, 1);
    const linkedEntry = await QueueEntryModel.findOne({ customerId: clientId }).lean();
    const otherEntry = await QueueEntryModel.findOne({ customerId: otherClientId }).lean();
    assert.ok(linkedEntry && otherEntry);
    assert.equal(await code(clientQueueEntry(clientContext(clientId), otherEntry!._id)), 'NOT_FOUND', 'un client ne lit pas le passage d’un autre client');
    assert.equal(await code(clientQueueEntry(clientContext(otherClientId), linkedEntry!._id)), 'NOT_FOUND');
    const display = await publicQueueDisplay(slug, now);
    assert.equal(JSON.stringify(display).includes('+216'), false, 'l’écran public ne contient aucun téléphone');
    assert.equal(JSON.stringify(display).includes('Client Lié'), false, 'l’écran public ne contient aucun nom');

    assert.equal(await code(listQueue(chef)), 'FORBIDDEN', 'le chef ne consulte pas la file');
    assert.equal(await code(createQueueTable(cashier, { label: 'Table interdite', capacity: 4 }, request)), 'FORBIDDEN', 'le caissier ne configure pas les capacités');
    await setQueueTableState(cashier, large.id, { state: 'OCCUPIED' }, request);
    assert.equal(await code(callQueueEntry(cashier, linkedEntry!._id, { tableId: large.id }, request, now)), 'TABLE_UNAVAILABLE');
    await setQueueTableState(cashier, large.id, { state: 'FREE' }, request);
    assert.equal(await code(callQueueEntry(cashier, linkedEntry!._id, { tableId: small.id }, request, now)), 'TABLE_TOO_SMALL', 'aucune table trop petite n’est attribuée');

    const called = await callQueueEntry(cashier, linkedEntry!._id, { tableId: large.id }, request, now);
    assert.equal(called.status, 'called');
    const anonymousToken = anonymous.trackingPath.split('/').at(-1)!;
    assert.equal(await code(seatQueueEntry(cashier, anonymousToken, request, now)), 'NOT_FOUND', 'un jeton de suivi ne donne pas accès aux actions caissier');
    assert.equal(await code(seatQueueEntry(cashier, otherEntry!._id, request, now)), 'QUEUE_ENTRY_NOT_CALLABLE', 'un groupe non appelé ne peut pas être installé');
    const seated = await seatQueueEntry(cashier, linkedEntry!._id, request, now);
    assert.equal(seated.status, 'seated');
    assert.equal(await code(markQueueAbsent(cashier, linkedEntry!._id, request, now)), 'QUEUE_ENTRY_SEATED');
    assert.equal(await code(removeQueueEntry(cashier, linkedEntry!._id, { reason: 'Motif de test' }, request, now)), 'QUEUE_ENTRY_SEATED');
    await setQueueTableState(cashier, large.id, { state: 'FREE' }, request);

    const expireCandidate = await joinQueue(slug, { name: 'Expire bientôt', partySize: 5 } as JoinQueueDto, null, now);
    const expireEntry = await QueueEntryModel.findOne({ trackingTokenHash: { $exists: true }, dailyNumber: expireCandidate.dailyNumber, organizationId: orgId }).lean();
    assert.ok(expireEntry);
    await callQueueEntry(cashier, expireEntry!._id, { tableId: large.id }, request, now);
    const afterExpiry = new Date(now.getTime() + 5 * 60_000);
    const queueAfterExpiry = await listQueue(cashier, afterExpiry);
    assert.equal(queueAfterExpiry.items.find((entry) => entry.id === expireEntry!._id)?.status, 'absent');
    assert.equal((await RestaurantTableModel.findById(large.id).lean())?.heldByQueueEntryId, null, 'l’expiration libère la table retenue');
    assert.equal(await QueueNotificationLogModel.countDocuments({ organizationId: orgId, queueEntryId: linkedEntry!._id, channel: 'SIMULATED' }), 1);
    const notification = await QueueNotificationLogModel.findOne({ queueEntryId: linkedEntry!._id }).lean();
    assert.equal(Object.hasOwn(notification ?? {}, 'phone'), false, 'le journal de notification ne stocke pas le téléphone');

    await updateQueueSettings(patron, { suspended: true, suspensionReason: 'Fin de service de test' }, request);
    assert.equal(await code(joinQueue(slug, { name: 'Refusé', partySize: 1 } as JoinQueueDto, null, now)), 'QUEUE_SUSPENDED');
    await updateQueueSettings(patron, { suspended: false }, request);
    await joinQueue(otherSlug, { name: 'Autre restaurant', partySize: 1 } as JoinQueueDto, null, now);
    assert.equal(await code(callQueueEntry(cashier, (await QueueEntryModel.findOne({ organizationId: otherOrgId }).lean())!._id, { tableId: small.id }, request, now)), 'NOT_FOUND');

    const volunteer = await joinQueue(slug, { name: 'Retrait volontaire', partySize: 1 } as JoinQueueDto, null, now);
    const volunteerToken = volunteer.trackingPath.split('/').at(-1)!;
    const left = await leaveQueueByToken(volunteerToken, now);
    assert.equal(left.status, 'removed');
    console.log('PASS: file isolée, numérotation, comptes clients liés, confidentialité, rôles, capacité, installation, expiration, suspension et retrait volontaire.');
  } finally {
    await Promise.all([
      ...[QueueEntryModel, QueueCounterModel, QueueNotificationLogModel, RestaurantTableModel, AuditLogModel].map((model) => model.deleteMany({ organizationId: { $in: [orgId, otherOrgId] } })),
      QueueSettingsModel.deleteMany({ _id: { $in: [orgId, otherOrgId] } }),
      OrganizationModel.deleteMany({ _id: { $in: [orgId, otherOrgId] } }),
      UserModel.deleteMany({ _id: { $in: [clientId, otherClientId] } }),
    ]);
    await mongoose.disconnect();
  }
});
