import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/push-core.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const { leaveDecisionMessage, leaveRequestMessage, isDeadTokenError, isPlausibleToken, normalizePlatform } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

test('decision de conge : message pour l\'employe, sans motif', () => {
  const ok = leaveDecisionMessage({ approved: true, startDate: '2026-12-14', endDate: '2026-12-15' });
  assert.equal(ok.title, 'Congé validé');
  assert.equal(ok.body, 'Votre demande du 14/12 au 15/12 a été validée.');
  assert.equal(ok.url, '/personnel');
  const ko = leaveDecisionMessage({ approved: false, startDate: '2026-12-21', endDate: '2026-12-21' });
  assert.equal(ko.title, 'Congé refusé');
  assert.equal(ko.body, 'Votre demande du 21/12 a été refusée.');
});

test('nouvelle demande : message pour le patron, ouvre la page Congés', () => {
  const m = leaveRequestMessage({ memberName: 'Amine Jlassi', startDate: '2026-12-14', endDate: '2026-12-15' });
  assert.equal(m.title, 'Nouvelle demande de congé');
  assert.equal(m.body, 'Amine Jlassi demande un congé du 14/12 au 15/12.');
  assert.equal(m.url, '/personnel/conges');
});

test('jeton mort : seuls les codes « jeton invalide » le font supprimer', () => {
  assert.equal(isDeadTokenError('messaging/registration-token-not-registered'), true);
  assert.equal(isDeadTokenError('messaging/invalid-registration-token'), true);
  assert.equal(isDeadTokenError('messaging/internal-error'), false, 'panne FCM : on garde le jeton');
  assert.equal(isDeadTokenError(undefined), false);
});

test('jeton recu du navigateur : validation de forme', () => {
  assert.equal(isPlausibleToken('a'.repeat(150)), true);
  assert.equal(isPlausibleToken('court'), false);
  assert.equal(isPlausibleToken('a'.repeat(5000)), false);
  assert.equal(isPlausibleToken('avec des espaces ' + 'a'.repeat(30)), false);
  assert.equal(isPlausibleToken(42), false);
  assert.equal(isPlausibleToken(undefined), false);
});

test('plateforme : android reconnu, tout le reste = web', () => {
  assert.equal(normalizePlatform('android'), 'android');
  assert.equal(normalizePlatform('web'), 'web');
  assert.equal(normalizePlatform(undefined), 'web');
  assert.equal(normalizePlatform('ios'), 'web');
});
