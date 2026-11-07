import test from 'node:test';
import assert from 'node:assert/strict';
import { Permission, resolvePermissions } from '../src/lib/permissions';
import {
  calledEntryExpired,
  estimateQueueWaitMinutes,
  liveTableState,
  nextDailySequence,
  selectQueueTable,
  tableCanHostParty,
} from '../src/lib/queue-core';

test('la numérotation est isolée par jour et repart à 1 le lendemain', () => {
  assert.equal(nextDailySequence(null, null, '2026-11-03'), 1);
  assert.equal(nextDailySequence('2026-11-03', 14, '2026-11-03'), 15);
  assert.equal(nextDailySequence('2026-11-02', 14, '2026-11-03'), 1);
});

test('seuls le patron et le caissier reçoivent les permissions de file', () => {
  assert.ok(resolvePermissions('PATRON').includes(Permission.QUEUE_MANAGE));
  assert.ok(resolvePermissions('PATRON').includes(Permission.QUEUE_CONFIGURE));
  assert.ok(resolvePermissions('CAISSIER').includes(Permission.QUEUE_MANAGE));
  assert.ok(!resolvePermissions('CAISSIER').includes(Permission.QUEUE_CONFIGURE));
  for (const role of ['CHEF', 'LIVREUR', 'FOURNISSEUR'] as const) {
    assert.ok(!resolvePermissions(role).includes(Permission.QUEUE_MANAGE));
    assert.ok(!resolvePermissions(role).includes(Permission.QUEUE_CONFIGURE));
  }
});

test('l’attente est une estimation des groupes devant et des tables adaptées disponibles', () => {
  assert.equal(estimateQueueWaitMinutes(5, 45, 3), 75);
  assert.equal(estimateQueueWaitMinutes(0, 45, 0), 0);
  assert.equal(estimateQueueWaitMinutes(2, 45, 0), null);
});

test('une table trop petite, occupée, retenue ou réservée ne peut pas recevoir le groupe', () => {
  assert.equal(tableCanHostParty(4, 4), true);
  assert.equal(tableCanHostParty(5, 4), false);
  assert.equal(tableCanHostParty(0, 4), false);
  const selected = selectQueueTable([
    { id: 'small', capacity: 2 },
    { id: 'busy', capacity: 6, state: 'OCCUPIED' },
    { id: 'held', capacity: 6, heldByQueueEntryId: 'entry' },
    { id: 'reserved', capacity: 6, reserved: true },
    { id: 'available', capacity: 6, state: 'FREE' },
  ], 6);
  assert.equal(selected?.id, 'available');
});

test('un appel expire après cinq minutes et une table réservée est affichée comme indisponible', () => {
  const calledAt = new Date('2026-11-03T12:00:00.000Z');
  assert.equal(calledEntryExpired('called', calledAt, new Date('2026-11-03T12:04:59.999Z')), false);
  assert.equal(calledEntryExpired('called', calledAt, new Date('2026-11-03T12:05:00.000Z')), true);
  assert.equal(calledEntryExpired('waiting', calledAt, new Date('2026-11-03T12:10:00.000Z')), false);
  assert.equal(liveTableState('FREE', true, false), 'RESERVED');
  assert.equal(liveTableState('OCCUPIED', false, true), 'OCCUPIED');
  assert.equal(liveTableState('FREE', false, false), 'FREE');
});
