// Test d'integration explicite du module Personnel contre la VRAIE base (MONGODB_URI du .env).
// Tout est cree sous un restaurant temporaire et supprime dans `finally` : lancez-le sans crainte.
//   node tests/staff-integration.cjs
require('reflect-metadata');
require('@next/env').loadEnvConfig(process.cwd());
const ts = require('typescript'), fs = require('node:fs');
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, experimentalDecorators: true, emitDecoratorMetadata: true } }).outputText, file);
const assert = require('node:assert/strict'), { randomUUID } = require('node:crypto'), mongoose = require('mongoose');
const { connectDb } = require('../src/lib/db.ts');
const { resolvePermissions } = require('../src/lib/permissions.ts');
const { addDays, dateInTz, weekStart } = require('../src/lib/staff-core.ts');
const { UserModel } = require('../src/models/user.ts');
const { MembershipModel } = require('../src/models/membership.ts');
const { AuditLogModel } = require('../src/models/audit-log.ts');
const { StaffProfileModel, StaffShiftModel, StaffTimeEntryModel, StaffLeaveModel } = require('../src/models/staff.ts');
const staff = require('../src/services/staff.ts');
const planning = require('../src/services/staff-planning.ts');
const time = require('../src/services/staff-time.ts');
const leaves = require('../src/services/staff-leaves.ts');
const insights = require('../src/services/staff-insights.ts');

const req = { headers: new Headers() };
const orgId = randomUUID(), otherOrgId = randomUUID();
const people = ['PATRON', 'CHEF', 'CAISSIER', 'PERSONNEL'].map((role) => ({ role, userId: randomUUID(), membershipId: randomUUID() }));
const outsider = { userId: randomUUID(), membershipId: randomUUID() };
const ctx = (p, organizationId = orgId) => ({
  organizationId, organizationName: 'Test personnel', organizationType: 'RESTAURANT', userId: p.userId, membershipId: p.membershipId,
  firstName: p.role, lastName: 'Test', role: p.role, permissions: resolvePermissions(p.role),
});
const [patron, chef, caissier] = people.map((p) => ctx(p));
const code = async (promise) => { try { await promise; return null; } catch (e) { return e.code ?? e.message; } };

(async () => {
  await connectDb();
  await StaffTimeEntryModel.init();
  try {
    // Donnees : 3 employes du restaurant + 1 employe d'un AUTRE restaurant.
    for (const p of [...people, { ...outsider, role: 'CHEF' }]) {
      await UserModel.create({ _id: p.userId, email: `${p.userId}@test.invalid`, passwordHash: 'x'.repeat(60), firstName: p.role, lastName: 'Test' });
    }
    for (const p of people) await MembershipModel.create({ _id: p.membershipId, userId: p.userId, organizationId: orgId, role: p.role });
    await MembershipModel.create({ _id: outsider.membershipId, userId: outsider.userId, organizationId: otherOrgId, role: 'CHEF' });

    // --- Equipe et fiches
    assert.equal((await staff.listTeam(patron)).length, 4, 'seule l\'equipe du restaurant est listee (role Personnel compris)');
    const profile = { position: 'CUISINE', contractType: 'CDI', weeklyHours: 40 };
    assert.equal((await staff.saveProfile(patron, chef.membershipId, profile, req)).hasProfile, true);
    await staff.saveProfile(patron, chef.membershipId, { ...profile, weeklyHours: 30 }, req); // mise a jour, pas de doublon
    assert.equal(await StaffProfileModel.countDocuments({ organizationId: orgId, membershipId: chef.membershipId }), 1);
    assert.equal(await code(staff.saveProfile(patron, outsider.membershipId, profile, req)), 'NOT_FOUND', 'employe d\'un autre restaurant introuvable');
    await staff.saveProfile(patron, caissier.membershipId, { position: 'CAISSE', contractType: 'CDD', weeklyHours: 20 }, req);

    // --- Planning : creation, conflits, isolation, course critique
    const monday = weekStart(addDays(dateInTz(new Date(), 'Africa/Tunis'), 7)); // semaine prochaine : pas de souci de "passe"
    const day = (n) => addDays(monday, n);
    const shift = (over = {}) => ({ membershipId: chef.membershipId, date: day(0), startTime: '11:00', endTime: '15:00', position: 'CUISINE', ...over });
    const first = await planning.createShift(patron, shift(), req);
    assert.equal(first.shift.minutes, 240);
    assert.equal(await code(planning.createShift(patron, shift({ startTime: '14:00', endTime: '18:00' }), req)), 'SHIFT_CONFLICT');
    assert.equal(await code(planning.createShift(patron, shift({ membershipId: outsider.membershipId }), req)), 'NOT_FOUND');
    assert.equal(await code(planning.createShift(patron, shift({ endTime: '10:00' }), req)), 'VALIDATION_ERROR');
    const raced = await Promise.all([1, 2].map(() => code(planning.createShift(patron, shift({ date: day(1) }), req))));
    const kept = raced.filter((r) => r === null).length;
    assert.ok(kept <= 1, 'deux creations simultanees : jamais deux services');
    assert.equal(await StaffShiftModel.countDocuments({ organizationId: orgId, membershipId: chef.membershipId, date: day(1), status: 'PLANNED' }), kept);
    // Course decalee : la premiere revérifie avant que la seconde n'existe (cas qui laissait passer deux services).
    await StaffShiftModel.deleteMany({ organizationId: orgId, membershipId: chef.membershipId, date: day(2) });
    const staggered = await Promise.all([
      code(planning.createShift(patron, shift({ date: day(2) }), req)),
      new Promise((r) => setTimeout(r, 5)).then(() => code(planning.createShift(patron, shift({ date: day(2) }), req))),
    ]);
    assert.ok(staggered.filter((r) => r === null).length <= 1, 'course decalee : jamais deux services');
    assert.ok(await StaffShiftModel.countDocuments({ organizationId: orgId, membershipId: chef.membershipId, date: day(2), status: 'PLANNED' }) <= 1);
    const moved = await planning.updateShift(patron, first.shift.id, { startTime: '12:00' }, req);
    assert.equal(moved.shift.startTime, '12:00');
    // Modification qui heurte un service : le service d'origine doit rester intact.
    const blocker = await planning.createShift(patron, shift({ date: day(3), startTime: '18:00', endTime: '22:00' }), req);
    const target = await planning.createShift(patron, shift({ date: day(3), startTime: '11:00', endTime: '15:00' }), req);
    assert.equal(await code(planning.updateShift(patron, target.shift.id, { startTime: '17:00', endTime: '20:00' }, req)), 'SHIFT_CONFLICT');
    const intact = await StaffShiftModel.findById(target.shift.id).lean();
    assert.equal(intact?.startTime, '11:00', 'le service d\'origine reste intact');
    await planning.cancelShift(patron, blocker.shift.id, req);
    const cancelled = await planning.cancelShift(patron, first.shift.id, req);
    assert.equal(cancelled.status, 'CANCELLED');
    assert.equal((await planning.cancelShift(patron, first.shift.id, req)).status, 'CANCELLED', 'annulation idempotente');
    assert.equal(await code(planning.updateShift(patron, first.shift.id, { startTime: '13:00' }, req)), 'SHIFT_CANCELLED');
    await planning.createShift(patron, shift({ membershipId: caissier.membershipId, date: day(2), position: 'CAISSE' }), req);
    // Service de nuit : 22h -> 2h, et le service du lendemain a 1h est refuse.
    const night = await planning.createShift(patron, shift({ date: day(5), startTime: '22:00', endTime: '02:00' }), req);
    assert.equal(night.shift.minutes, 240);
    assert.equal(await code(planning.createShift(patron, shift({ date: day(6), startTime: '01:00', endTime: '05:00' }), req)), 'SHIFT_CONFLICT');
    await planning.cancelShift(patron, night.shift.id, req);

    // --- Visibilite : le caissier ne voit QUE son planning, meme en demandant celui d'un autre
    const range = { from: monday, to: addDays(monday, 6) };
    const all = await planning.listShifts(patron, range);
    assert.ok(all.shifts.length >= 3);
    const mine = await planning.listShifts(caissier, range);
    assert.ok(mine.shifts.length === 1 && mine.shifts.every((s) => s.membershipId === caissier.membershipId));
    assert.equal(await code(planning.listShifts(caissier, { ...range, membershipId: chef.membershipId })), 'FORBIDDEN');

    // --- Conges : demande, decision unique, effet sur le planning
    const leaveInput = { type: 'CONGE_PAYE', startDate: day(3), endDate: day(4), reason: 'Test' };
    const request = await leaves.requestLeave(caissier, leaveInput, req);
    assert.equal(request.status, 'PENDING');
    assert.equal(await code(leaves.requestLeave(caissier, { ...leaveInput, startDate: day(4), endDate: day(5) }, req)), 'LEAVE_OVERLAP');
    assert.equal(await code(leaves.decideLeave(patron, request.id, 'REJECTED', {}, req)), 'VALIDATION_ERROR', 'refus sans raison');
    const decisions = await Promise.all([
      code(leaves.decideLeave(patron, request.id, 'APPROVED', {}, req)),
      code(leaves.decideLeave(patron, request.id, 'REJECTED', { decisionNote: 'Trop tard' }, req)),
    ]);
    assert.equal(decisions.filter((r) => r === null).length, 1, 'une seule decision possible');
    const finalState = (await leaves.listLeaves(patron, {})).find((l) => l.id === request.id);
    if (finalState.status === 'APPROVED') {
      assert.equal(await code(planning.createShift(patron, shift({ membershipId: caissier.membershipId, date: day(3), position: 'CAISSE' }), req)), 'ON_LEAVE');
    }
    // --- Notification : l'employe voit la decision sur SA demande, pas les autres, et peut la marquer lue
    const unread = await leaves.listLeaveNotifications(caissier);
    assert.ok(unread.some((l) => l.id === request.id && l.status === finalState.status), 'decision notifiee');
    assert.equal((await leaves.listLeaveNotifications(chef)).length, 0, 'pas la decision d\'un autre');
    assert.equal((await leaves.listLeaveNotifications(patron)).length, 0, 'le patron n\'a pas de demande');
    assert.equal((await leaves.listLeaveNotifications({ ...caissier, organizationId: otherOrgId })).length, 0, 'autre restaurant');
    assert.equal((await leaves.markLeaveNotificationsRead(chef)).marked, 0, 'ne marque pas les notifications d\'un autre');
    assert.ok((await leaves.markLeaveNotificationsRead(caissier)).marked >= 1);
    assert.equal((await leaves.listLeaveNotifications(caissier)).length, 0, 'lue : disparait');
    // --- Impact d'une demande : le service du caissier tombe pendant sa demande, personne d'autre en CAISSE
    await planning.createShift(patron, shift({ membershipId: caissier.membershipId, date: day(5), position: 'CAISSE' }), req);
    const impactReq = await leaves.requestLeave(caissier, { type: 'AUTRE', startDate: day(5), endDate: day(5) }, req);
    const impact = await insights.getLeaveImpact(patron, impactReq.id);
    assert.equal(impact.level, 'CRITIQUE', 'service sans collegue du meme poste');
    assert.equal(impact.uncoveredCount, 1);
    assert.ok(['ia', 'regles'].includes(impact.summary.mode));
    assert.equal(await code(insights.getLeaveImpact({ ...patron, organizationId: otherOrgId }, impactReq.id)), 'NOT_FOUND', 'autre restaurant');
    await leaves.cancelLeave(caissier, impactReq.id, req);

    assert.equal(await code(leaves.requestLeave(patron, { type: 'CONGE_PAYE', startDate: day(5), endDate: day(5) }, req)), 'FORBIDDEN', 'le patron ne demande pas de conge');
    assert.equal((await leaves.listLeaves(caissier, {})).every((l) => l.membershipId === caissier.membershipId), true);
    // Demandes simultanees sur la meme periode : jamais deux conges qui se chevauchent.
    const twin = { type: 'CONGE_PAYE', startDate: addDays(monday, 20), endDate: addDays(monday, 21) };
    await Promise.all([1, 2].map(() => code(leaves.requestLeave(chef, twin, req))));
    assert.ok(await StaffLeaveModel.countDocuments({ organizationId: orgId, membershipId: chef.membershipId, startDate: twin.startDate, status: { $in: ['PENDING', 'APPROVED'] } }) <= 1);
    // Un conge valide deja commence ne s'annule plus, meme par le patron.
    const started = await StaffLeaveModel.create({ organizationId: orgId, membershipId: caissier.membershipId, type: 'CONGE_PAYE', startDate: addDays(dateInTz(new Date(), 'Africa/Tunis'), -2), endDate: addDays(dateInTz(new Date(), 'Africa/Tunis'), -1), days: 2, status: 'APPROVED' });
    assert.equal(await code(leaves.cancelLeave(patron, String(started._id), req)), 'LEAVE_STARTED');

    // --- Pointage : le patron ne pointe pas ; une seule session ouverte, depart, correction tracee
    assert.equal(await code(time.clockIn(patron)), 'FORBIDDEN');
    assert.equal((await time.getMyDay(patron)).canClockIn, false);
    assert.equal((await time.getMyDay(chef)).canClockIn, true);
    const attempts = await Promise.all([1, 2].map(() => code(time.clockIn(chef))));
    assert.equal(attempts.filter((r) => r === null).length, 1, 'deux arrivees simultanees : une seule session');
    assert.equal(await code(time.clockIn(chef)), 'ALREADY_CLOCKED_IN');
    assert.ok((await time.getMyDay(chef)).openEntry);
    const out = await time.clockOut(chef);
    assert.equal(out.open, false);
    assert.equal(await code(time.clockOut(chef)), 'NOT_CLOCKED_IN');
    const before = new Date(Date.now() - 4 * 3600_000), after = new Date(Date.now() - 3600_000);
    assert.equal(await code(time.correctEntry(patron, out.id, { clockInAt: before.toISOString(), clockOutAt: after.toISOString(), note: '' }, req)), 'VALIDATION_ERROR');
    const fixed = await time.correctEntry(patron, out.id, { clockInAt: before.toISOString(), clockOutAt: after.toISOString(), note: 'Oubli de pointage' }, req);
    assert.equal(fixed.minutes, 180);
    // Une correction ne peut pas chevaucher une autre session de la meme personne.
    const second = await StaffTimeEntryModel.create({ organizationId: orgId, membershipId: chef.membershipId, date: dateInTz(new Date(), 'Africa/Tunis'), clockInAt: new Date(Date.now() - 8 * 3600_000), clockOutAt: new Date(Date.now() - 6 * 3600_000), open: false });
    assert.equal(await code(time.correctEntry(patron, String(second._id), { clockInAt: new Date(Date.now() - 8 * 3600_000).toISOString(), clockOutAt: new Date(Date.now() - 2 * 3600_000).toISOString(), note: 'Test chevauchement' }, req)), 'ENTRY_OVERLAP');
    await StaffTimeEntryModel.deleteOne({ _id: second._id });
    assert.equal(await StaffTimeEntryModel.countDocuments({ organizationId: orgId, membershipId: chef.membershipId }), 1);
    assert.equal(await code(time.correctEntry({ ...patron, organizationId: otherOrgId }, out.id, { clockInAt: before.toISOString(), note: 'x y z' }, req)), 'NOT_FOUND', 'autre restaurant');

    // --- Tableau de bord, anomalies, assistant
    const dash = await insights.getDashboard(patron);
    assert.equal(dash.headcount, 3, 'le patron ne pointe pas : il n\'est pas compte (chef, caissier, personnel)');
    const anomalies = await insights.getAnomalies(patron, { from: addDays(dateInTz(new Date(), 'Africa/Tunis'), -7), to: dateInTz(new Date(), 'Africa/Tunis') });
    assert.ok(['ia', 'regles'].includes(anomalies.summary.mode));
    const plan = await insights.suggestWeek(patron, { weekStart: addDays(monday, 7), needs: [{ position: 'CUISINE', slot: 'MIDI', count: 1 }] });
    assert.equal(plan.proposals.length, 6, 'une personne en cuisine a 30 h : 6 services de 4 h max, plafond de 6 jours');
    assert.equal(await code(insights.suggestWeek(patron, { weekStart: addDays(monday, 1), needs: plan.proposals.length ? [{ position: 'CUISINE', slot: 'MIDI', count: 1 }] : [] })), 'VALIDATION_ERROR', 'la semaine doit commencer un lundi');
    const applied = await planning.bulkCreateShifts(patron, { shifts: plan.proposals.map(({ memberName, ...p }) => p) }, req);
    assert.equal(applied.created.length, 6);
    assert.equal((await planning.bulkCreateShifts(patron, { shifts: plan.proposals.map(({ memberName, ...p }) => p) }, req)).skipped.length, 6, 'rejouer la proposition ne cree aucun doublon');

    // --- Historique
    assert.ok(await AuditLogModel.countDocuments({ organizationId: orgId, action: /^STAFF_/ }) >= 8);
    console.log('PASS: fiches, planning (conflits, courses critiques, isolation entre restaurants), visibilite par role, conges (decision unique, auto-validation patron), pointage (session unique, correction tracee), tableau de bord, anomalies, assistant, historique.');
  } finally {
    const userIds = [...people.map((p) => p.userId), outsider.userId];
    await Promise.all([
      ...[StaffProfileModel, StaffShiftModel, StaffTimeEntryModel, StaffLeaveModel, AuditLogModel, MembershipModel].map((m) => m.deleteMany({ organizationId: { $in: [orgId, otherOrgId] } })),
      UserModel.deleteMany({ _id: { $in: userIds } }),
    ]);
    await mongoose.disconnect();
  }
})().catch((e) => { console.error(e.name, e.message, e.stack?.split('\n').slice(1, 4).join('\n')); process.exitCode = 1; });
