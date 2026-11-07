import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const load = async (file) => {
  const js = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
};
const { paidLeaveBalance, leaveDaysWithin, hoursFr, toCsv, isClockInReminderDue } = await load('../src/lib/staff-core.ts');
const { clockInReminderMessage } = await load('../src/lib/push-core.ts');

const leave = (o) => ({ membershipId: 'm1', type: 'CONGE_PAYE', startDate: '2026-07-01', endDate: '2026-07-05', days: 5, status: 'APPROVED', ...o });

test('solde de conges : valides et en attente deduits, maladie et autres annees ignorees', () => {
  const b = paidLeaveBalance([
    leave({}),
    leave({ status: 'PENDING', startDate: '2026-12-21', days: 3 }),
    leave({ status: 'REJECTED', days: 4 }),
    leave({ status: 'CANCELLED', days: 4 }),
    leave({ type: 'MALADIE', days: 10 }),
    leave({ startDate: '2025-08-01', days: 6 }),
    leave({ membershipId: 'm2', days: 9 }),
  ], 'm1', 24, 2026);
  assert.deepEqual(b, { year: 2026, allowance: 24, used: 5, pending: 3, remaining: 16 });
  assert.equal(paidLeaveBalance([leave({ days: 30 })], 'm1', 24, 2026).remaining, 0, 'jamais negatif');
});

test('export : jours de conge coupes au mois, heures a la francaise, CSV echappe', () => {
  assert.equal(leaveDaysWithin({ startDate: '2026-10-29', endDate: '2026-11-03' }, '2026-11-01', '2026-11-30'), 3);
  assert.equal(leaveDaysWithin({ startDate: '2026-12-01', endDate: '2026-12-03' }, '2026-11-01', '2026-11-30'), 0);
  assert.equal(hoursFr(750), '12,50');
  assert.equal(hoursFr(0), '0,00');
  assert.equal(toCsv([['Nom', 'Heures'], ['Ben "Sami"; Ali', 12]]), 'Nom;Heures\r\n"Ben ""Sami""; Ali";12\r\n');
});

test('rappel de pointage : entre 10 min et 1 h de retard, jamais si deja pointe', () => {
  const start = new Date('2026-11-07T10:00:00Z');
  const at = (min) => new Date(start.getTime() + min * 60_000);
  assert.equal(isClockInReminderDue({ shiftStart: start, now: at(9), clockedIn: false }), false);
  assert.equal(isClockInReminderDue({ shiftStart: start, now: at(10), clockedIn: false }), true);
  assert.equal(isClockInReminderDue({ shiftStart: start, now: at(59), clockedIn: false }), true);
  assert.equal(isClockInReminderDue({ shiftStart: start, now: at(60), clockedIn: false }), false);
  assert.equal(isClockInReminderDue({ shiftStart: start, now: at(20), clockedIn: true }), false);
  assert.deepEqual(clockInReminderMessage({ startTime: '11:00' }), { title: 'Pensez à pointer', body: 'Votre service de 11:00 a commencé : pointez votre arrivée.', url: '/personnel' });
});
