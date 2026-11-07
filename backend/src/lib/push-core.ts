/**
 * Regles pures des notifications push (aucun import : testable seul).
 * Les messages ne contiennent JAMAIS le motif d'une decision ni de donnee sensible :
 * ils s'affichent sur un ecran verrouille. La personne ouvre l'appli pour le detail.
 */

export interface PushMessage {
  title: string;
  body: string;
  /** Page a ouvrir au clic (chemin relatif a l'application). */
  url: string;
}

/** « 2026-12-14 » -> « 14/12 ». */
function shortDate(date: string): string {
  const [, m, d] = date.split('-');
  return `${d}/${m}`;
}

function period(startDate: string, endDate: string): string {
  return startDate === endDate ? `du ${shortDate(startDate)}` : `du ${shortDate(startDate)} au ${shortDate(endDate)}`;
}

/** Pour l'employe : sa demande a ete validee ou refusee. */
export function leaveDecisionMessage(input: { approved: boolean; startDate: string; endDate: string }): PushMessage {
  return {
    title: input.approved ? 'Congé validé' : 'Congé refusé',
    body: `Votre demande ${period(input.startDate, input.endDate)} a été ${input.approved ? 'validée' : 'refusée'}.`,
    url: '/personnel',
  };
}

/** Pour le patron : une nouvelle demande attend sa decision. */
export function leaveRequestMessage(input: { memberName: string; startDate: string; endDate: string }): PushMessage {
  return {
    title: 'Nouvelle demande de congé',
    body: `${input.memberName} demande un congé ${period(input.startDate, input.endDate)}.`,
    url: '/personnel/conges',
  };
}

/** Codes d'erreur FCM qui signifient « ce jeton est mort » : on le supprime de la base. */
const DEAD_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

export function isDeadTokenError(code: string | undefined): boolean {
  return !!code && DEAD_TOKEN_CODES.has(code);
}

/** Jeton recu du navigateur : chaine non vide, taille raisonnable, sans espace. */
export function isPlausibleToken(token: unknown): token is string {
  return typeof token === 'string' && token.length >= 20 && token.length <= 4096 && !/\s/.test(token);
}

/** Type d'appareil qui enregistre un jeton : navigateur (par defaut) ou application Android. */
export type PushPlatform = 'web' | 'android';

/** Toute valeur inconnue retombe sur « web » : un client ancien continue de fonctionner. */
export function normalizePlatform(value: unknown): PushPlatform {
  return value === 'android' ? 'android' : 'web';
}

/** Identifiant du canal de notification Android cree par l'application. */
export const ANDROID_CHANNEL_ID = 'restostock-equipe';

/** Pour l'employe : son service a commence et il n'a pas pointe son arrivee. */
export function clockInReminderMessage(input: { startTime: string }): PushMessage {
  return {
    title: 'Pensez à pointer',
    body: `Votre service de ${input.startTime} a commencé : pointez votre arrivée.`,
    url: '/personnel',
  };
}
