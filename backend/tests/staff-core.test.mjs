import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/staff-core.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const core = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const {
  isDateStr, isTimeStr, addDays, weekStart, eachDate, daysInclusive, shiftMinutes, timesOverlap, rangesOverlap,
  zonedToUtc, dateInTz, findShiftConflict, isOnApprovedLeave, plannedMinutesByMember, workedMinutesByMember,
  detectAnomalies, suggestPlanning, computeLeaveImpact, shiftEndDate,
} = core;

const TZ = 'Africa/Tunis'; // UTC+1 toute l'annee

test('dates et heures : formats stricts et vrai calendrier', () => {
  assert.equal(isDateStr('2026-02-28'), true);
  for (const bad of ['2026-02-30', '2026-13-01', '26-01-01', '2026-1-1', '', null, 20260101]) assert.equal(isDateStr(bad), false, String(bad));
  assert.equal(isTimeStr('09:05'), true);
  for (const bad of ['24:00', '9:05', '12:60', '', null]) assert.equal(isTimeStr(bad), false, String(bad));
});

test('semaine : lundi, addition de jours, bornes inclusives', () => {
  assert.equal(weekStart('2026-11-01'), '2026-10-26'); // dimanche -> lundi precedent
  assert.equal(weekStart('2026-10-26'), '2026-10-26');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.deepEqual(eachDate('2026-10-30', '2026-11-02'), ['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
  assert.equal(daysInclusive('2026-10-30', '2026-11-02'), 4);
  assert.equal(daysInclusive('2026-10-30', '2026-10-30'), 1);
});

test('chevauchement : deux services colles ne se chevauchent pas', () => {
  assert.equal(shiftMinutes('11:00', '15:00'), 240);
  assert.equal(timesOverlap('11:00', '15:00', '15:00', '18:00'), false);
  assert.equal(timesOverlap('11:00', '15:00', '14:59', '18:00'), true);
  assert.equal(rangesOverlap('2026-10-01', '2026-10-05', '2026-10-05', '2026-10-09'), true);
  assert.equal(rangesOverlap('2026-10-01', '2026-10-04', '2026-10-05', '2026-10-09'), false);
});

test('fuseau : Tunis (UTC+1) et Paris (heure d\'ete / d\'hiver)', () => {
  assert.equal(zonedToUtc('2026-10-26', '11:00', TZ).toISOString(), '2026-10-26T10:00:00.000Z');
  assert.equal(zonedToUtc('2026-07-01', '12:00', 'Europe/Paris').toISOString(), '2026-07-01T10:00:00.000Z'); // UTC+2
  assert.equal(zonedToUtc('2026-01-15', '12:00', 'Europe/Paris').toISOString(), '2026-01-15T11:00:00.000Z'); // UTC+1
  // 23:30 UTC le 26 = 00:30 le 27 a Tunis
  assert.equal(dateInTz(new Date('2026-10-26T23:30:00Z'), TZ), '2026-10-27');
});

test('conflit : meme personne, meme jour, creneaux qui se chevauchent seulement', () => {
  const existing = [
    { id: 's1', membershipId: 'm1', date: '2026-10-26', startTime: '11:00', endTime: '15:00', status: 'PLANNED' },
    { id: 's2', membershipId: 'm1', date: '2026-10-27', startTime: '11:00', endTime: '15:00', status: 'PLANNED' },
    { id: 's3', membershipId: 'm2', date: '2026-10-26', startTime: '11:00', endTime: '15:00', status: 'PLANNED' },
    { id: 's4', membershipId: 'm1', date: '2026-10-28', startTime: '11:00', endTime: '15:00', status: 'CANCELLED' },
  ];
  assert.equal(findShiftConflict(existing, { membershipId: 'm1', date: '2026-10-26', startTime: '14:00', endTime: '18:00' })?.id, 's1');
  assert.equal(findShiftConflict(existing, { membershipId: 'm1', date: '2026-10-26', startTime: '15:00', endTime: '18:00' }), null);
  assert.equal(findShiftConflict(existing, { membershipId: 'm1', date: '2026-10-28', startTime: '12:00', endTime: '14:00' }), null, 'service annule ignore');
  assert.equal(findShiftConflict(existing, { membershipId: 'm1', date: '2026-10-26', startTime: '12:00', endTime: '14:00' }, 's1'), null, 'modification : on s\'ignore soi-meme');
});

test('conges : seul un conge APPROVED bloque, bornes incluses', () => {
  const leaves = [
    { membershipId: 'm1', startDate: '2026-10-27', endDate: '2026-10-29', status: 'APPROVED' },
    { membershipId: 'm2', startDate: '2026-10-27', endDate: '2026-10-29', status: 'PENDING' },
  ];
  assert.equal(isOnApprovedLeave(leaves, 'm1', '2026-10-27'), true);
  assert.equal(isOnApprovedLeave(leaves, 'm1', '2026-10-29'), true);
  assert.equal(isOnApprovedLeave(leaves, 'm1', '2026-10-30'), false);
  assert.equal(isOnApprovedLeave(leaves, 'm2', '2026-10-28'), false);
});

test('heures : planifiees et pointees (session ouverte comptee jusqu\'a maintenant)', () => {
  const planned = plannedMinutesByMember([
    { membershipId: 'm1', date: 'd', startTime: '11:00', endTime: '15:00', status: 'PLANNED' },
    { membershipId: 'm1', date: 'd', startTime: '18:00', endTime: '23:00', status: 'PLANNED' },
    { membershipId: 'm1', date: 'd', startTime: '08:00', endTime: '10:00', status: 'CANCELLED' },
  ]);
  assert.equal(planned.get('m1'), 540);
  const now = new Date('2026-10-26T12:00:00Z');
  const worked = workedMinutesByMember([
    { membershipId: 'm1', date: 'd', clockInAt: new Date('2026-10-26T08:00:00Z'), clockOutAt: new Date('2026-10-26T10:30:00Z') },
    { membershipId: 'm1', date: 'd', clockInAt: new Date('2026-10-26T11:00:00Z'), clockOutAt: null },
  ], now);
  assert.equal(worked.get('m1'), 150 + 60);
});

const shift = (over = {}) => ({ id: 's', membershipId: 'm1', date: '2026-10-26', startTime: '11:00', endTime: '15:00', status: 'PLANNED', ...over });
const at = (hhmm, date = '2026-10-26') => zonedToUtc(date, hhmm, TZ);
const entry = (inT, outT, over = {}) => ({ id: 'e', membershipId: 'm1', date: '2026-10-26', clockInAt: at(inT), clockOutAt: outT ? at(outT) : null, ...over });
const base = { timeZone: TZ, now: at('23:59') };

test('anomalies : ponctuel, retard, depart anticipe, absence, conge', () => {
  const types = (input) => detectAnomalies({ ...base, leaves: [], ...input }).map((a) => a.type).sort();
  assert.deepEqual(types({ shifts: [shift()], entries: [entry('10:55', '15:00')] }), [], 'a l\'heure');
  assert.deepEqual(types({ shifts: [shift()], entries: [entry('11:09', '15:00')] }), [], 'dans la tolerance');
  assert.deepEqual(types({ shifts: [shift()], entries: [entry('11:25', '15:00')] }), ['LATE']);
  assert.deepEqual(types({ shifts: [shift()], entries: [entry('11:00', '14:30')] }), ['EARLY_LEAVE']);
  assert.deepEqual(types({ shifts: [shift()], entries: [] }), ['NO_SHOW']);
  assert.deepEqual(
    types({ shifts: [shift()], entries: [], leaves: [{ membershipId: 'm1', startDate: '2026-10-26', endDate: '2026-10-26', status: 'APPROVED' }] }),
    [], 'absence justifiee par un conge valide',
  );
  const late = detectAnomalies({ ...base, leaves: [], shifts: [shift()], entries: [entry('11:25', '15:00')] })[0];
  assert.equal(late.minutes, 25);
});

test('anomalies : service futur ou en cours ne donne pas d\'absence', () => {
  const future = detectAnomalies({ timeZone: TZ, now: at('09:00'), leaves: [], shifts: [shift()], entries: [] });
  assert.deepEqual(future, []);
  const running = detectAnomalies({ timeZone: TZ, now: at('13:00'), leaves: [], shifts: [shift()], entries: [] });
  assert.deepEqual(running, [], 'le service n\'est pas termine : pas encore d\'absence declaree');
});

test('anomalies : session oubliee ouverte et journee trop longue', () => {
  const forgotten = detectAnomalies({
    timeZone: TZ, now: at('23:59', '2026-10-27'), leaves: [], shifts: [],
    entries: [{ id: 'e1', membershipId: 'm1', date: '2026-10-26', clockInAt: at('11:00'), clockOutAt: null }],
  });
  assert.deepEqual(forgotten.map((a) => a.type), ['MISSING_CLOCK_OUT']);
  const stillOpen = detectAnomalies({
    timeZone: TZ, now: at('14:00'), leaves: [], shifts: [],
    entries: [{ id: 'e1', membershipId: 'm1', date: '2026-10-26', clockInAt: at('11:00'), clockOutAt: null }],
  });
  assert.deepEqual(stillOpen, [], 'une session recente n\'est pas un oubli');
  const long = detectAnomalies({
    ...base, leaves: [], shifts: [],
    entries: [
      { id: 'a', membershipId: 'm1', date: '2026-10-26', clockInAt: at('07:00'), clockOutAt: at('14:00') },
      { id: 'b', membershipId: 'm1', date: '2026-10-26', clockInAt: at('17:00'), clockOutAt: at('22:00') },
    ],
  });
  assert.deepEqual(long.map((a) => [a.type, a.minutes]), [['LONG_DAY', 720]]);
});

const week = eachDate('2026-10-26', '2026-11-01');
const staff = [
  { membershipId: 'c1', position: 'CUISINE', weeklyHours: 40 },
  { membershipId: 'c2', position: 'CUISINE', weeklyHours: 40 },
  { membershipId: 's1', position: 'SALLE', weeklyHours: 20 },
];

test('proposition : repartition equilibree et deterministe', () => {
  const needs = [{ position: 'CUISINE', slot: 'MIDI', count: 1 }];
  const run = () => suggestPlanning({ dates: week, needs, staff, existingShifts: [], leaves: [] });
  const { proposals, unfilled } = run();
  assert.equal(proposals.length, 7);
  assert.deepEqual(unfilled, []);
  const perPerson = proposals.reduce((m, p) => ({ ...m, [p.membershipId]: (m[p.membershipId] ?? 0) + 1 }), {});
  assert.ok(Math.abs(perPerson.c1 - perPerson.c2) <= 1, JSON.stringify(perPerson));
  assert.deepEqual(run(), { proposals, unfilled }, 'meme entree -> meme sortie');
});

test('proposition : respecte conges, volume du contrat, 6 jours max et besoins non couverts', () => {
  // Une seule personne en cuisine, en conge mardi.
  const solo = [{ membershipId: 'c1', position: 'CUISINE', weeklyHours: 40 }];
  const leaves = [{ membershipId: 'c1', startDate: '2026-10-27', endDate: '2026-10-27', status: 'APPROVED' }];
  const r = suggestPlanning({ dates: week, needs: [{ position: 'CUISINE', slot: 'MIDI', count: 1 }], staff: solo, existingShifts: [], leaves });
  assert.equal(r.proposals.some((p) => p.date === '2026-10-27'), false);
  assert.deepEqual(r.unfilled.map((u) => u.date), ['2026-10-27']);
  assert.equal(new Set(r.proposals.map((p) => p.date)).size, 6);

  // Salle : 20 h/semaine = 5 services de 4 h au plus.
  const s = suggestPlanning({ dates: week, needs: [{ position: 'SALLE', slot: 'MIDI', count: 1 }], staff, existingShifts: [], leaves: [] });
  assert.equal(s.proposals.length, 5);
  assert.equal(s.unfilled.length, 2);
  assert.ok(s.unfilled.every((u) => u.missing === 1));
});

test('proposition : ne double pas un service deja planifie ni un service existant', () => {
  const existing = [{ id: 'x', membershipId: 'c1', date: '2026-10-26', startTime: '11:00', endTime: '15:00', position: 'CUISINE', status: 'PLANNED' }];
  const r = suggestPlanning({ dates: ['2026-10-26'], needs: [{ position: 'CUISINE', slot: 'MIDI', count: 1 }], staff, existingShifts: existing, leaves: [] });
  assert.deepEqual(r.proposals, [], 'besoin deja couvert');
  const two = suggestPlanning({ dates: ['2026-10-26'], needs: [{ position: 'CUISINE', slot: 'MIDI', count: 2 }], staff, existingShifts: existing, leaves: [] });
  assert.deepEqual(two.proposals.map((p) => p.membershipId), ['c2'], 'c1 est deja pris sur ce creneau');
});

test('service de nuit : fin le lendemain, chevauchements entre deux jours', () => {
  assert.equal(shiftMinutes('22:00', '02:00'), 240);
  assert.equal(shiftMinutes('11:00', '11:00'), 0, 'debut = fin reste refuse (0 minute)');
  assert.equal(shiftEndDate({ date: '2026-10-31', startTime: '22:00', endTime: '02:00' }), '2026-11-01');
  assert.equal(shiftEndDate({ date: '2026-10-31', startTime: '11:00', endTime: '15:00' }), '2026-10-31');
  const night = [{ id: 'n1', membershipId: 'm1', date: '2026-10-31', startTime: '22:00', endTime: '02:00', status: 'PLANNED' }];
  assert.equal(findShiftConflict(night, { membershipId: 'm1', date: '2026-11-01', startTime: '01:00', endTime: '05:00' })?.id, 'n1', 'deborde sur le lendemain');
  assert.equal(findShiftConflict(night, { membershipId: 'm1', date: '2026-11-01', startTime: '02:00', endTime: '06:00' }), null, 'colle au matin : pas de conflit');
  assert.equal(findShiftConflict(night, { membershipId: 'm1', date: '2026-10-31', startTime: '20:00', endTime: '23:00' })?.id, 'n1');
  // Pas d'absence signalee tant que le service de nuit n'est pas fini (00:30 le lendemain).
  const atNight = zonedToUtc('2026-11-01', '00:30', TZ);
  const types = detectAnomalies({ shifts: night, entries: [], leaves: [], timeZone: TZ, now: atNight }).map((a) => a.type);
  assert.deepEqual(types, []);
  const after = detectAnomalies({ shifts: night, entries: [], leaves: [], timeZone: TZ, now: zonedToUtc('2026-11-01', '03:00', TZ) }).map((a) => a.type);
  assert.deepEqual(after, ['NO_SHOW']);
});

test('impact d\'un conge : equipe a decouvert, couverture par un collegue, conges deja pris', () => {
  const members = [
    { membershipId: 'c1', position: 'CUISINE' }, { membershipId: 'c2', position: 'CUISINE' },
    { membershipId: 's1', position: 'SALLE' }, { membershipId: 's2', position: 'SALLE' },
  ];
  const sh = (id, m, date, a, b, position) => ({ id, membershipId: m, date, startTime: a, endTime: b, position, status: 'PLANNED' });
  const shifts = [
    sh('a', 'c1', '2026-11-10', '11:00', '15:00', 'CUISINE'),   // c2 est la aussi -> couvert
    sh('b', 'c2', '2026-11-10', '11:00', '15:00', 'CUISINE'),
    sh('c', 'c1', '2026-11-11', '18:00', '23:00', 'CUISINE'),   // personne d'autre -> a decouvert
    sh('d', 'c1', '2026-11-20', '11:00', '15:00', 'CUISINE'),   // hors periode
    { ...sh('e', 'c1', '2026-11-10', '16:00', '17:00', 'CUISINE'), status: 'CANCELLED' }, // annule : ignore
  ];
  const leave = { membershipId: 'c1', startDate: '2026-11-10', endDate: '2026-11-11' };
  const r = computeLeaveImpact({ leave, requesterPosition: 'CUISINE', shifts, leaves: [], members });
  assert.equal(r.shifts.length, 2, 'seulement les services planifies de la periode');
  assert.deepEqual(r.shifts.map((s) => [s.id, s.coveredBy, s.uncovered]), [['a', 1, false], ['c', 0, true]]);
  assert.equal(r.uncoveredCount, 1);
  assert.equal(r.level, 'CRITIQUE');

  // Le collegue est lui-meme en conge valide le 10 : le service a n'est plus couvert.
  const off = [{ membershipId: 'c2', startDate: '2026-11-10', endDate: '2026-11-10', status: 'APPROVED' }];
  const r2 = computeLeaveImpact({ leave, requesterPosition: 'CUISINE', shifts, leaves: off, members });
  assert.equal(r2.shifts[0].coveredBy, 0);
  assert.equal(r2.uncoveredCount, 2);
  assert.equal(r2.sameRoleOff.length, 1);

  // Aucun service ni collegue absent : rien a signaler.
  const calm = computeLeaveImpact({ leave: { membershipId: 's1', startDate: '2026-12-01', endDate: '2026-12-02' }, requesterPosition: 'SALLE', shifts, leaves: [], members });
  assert.equal(calm.level, 'OK');
  assert.deepEqual(calm.shifts, []);

  // Service couvert mais a reaffecter : simple attention. Une demande concurrente du meme poste est signalee.
  const covered = computeLeaveImpact({
    leave: { membershipId: 'c1', startDate: '2026-11-10', endDate: '2026-11-10' }, requesterPosition: 'CUISINE', shifts,
    leaves: [{ membershipId: 'c2', startDate: '2026-11-09', endDate: '2026-11-10', status: 'PENDING' }], members,
  });
  assert.equal(covered.level, 'ATTENTION');
  assert.equal(covered.pendingOverlaps.length, 1);
  assert.equal(covered.pendingOverlaps[0].samePosition, true);
  // La moitie de l'equipe absente le meme jour : attention meme sans service.
  const crowd = computeLeaveImpact({
    leave: { membershipId: 's1', startDate: '2026-12-01', endDate: '2026-12-01' }, requesterPosition: 'SALLE', shifts: [],
    leaves: [{ membershipId: 'c1', startDate: '2026-12-01', endDate: '2026-12-01', status: 'APPROVED' }, { membershipId: 'c2', startDate: '2026-12-01', endDate: '2026-12-01', status: 'APPROVED' }], members,
  });
  assert.equal(crowd.peakAbsent, 3);
  assert.equal(crowd.level, 'ATTENTION');
});
