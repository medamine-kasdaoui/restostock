import { readFileSync } from 'node:fs';
import { cert, getApp, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import type { NextRequest } from 'next/server';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { AppError } from '../lib/errors';
import { ANDROID_CHANNEL_ID, isDeadTokenError, isPlausibleToken, normalizePlatform, type PushMessage } from '../lib/push-core';
import { MembershipModel, MembershipStatus } from '../models/membership';
import { PushTokenModel } from '../models/push-token';
import { MembershipRole } from '../lib/permissions';

/**
 * Notifications push (Firebase Cloud Messaging).
 * Identifiants du compte de service : FIREBASE_SERVICE_ACCOUNT_PATH (fichier JSON, hors git)
 * ou FIREBASE_SERVICE_ACCOUNT_JSON. Sans eux, le push est simplement desactive :
 * l'application fonctionne comme avant (les notifications dans l'appli restent la).
 */

let warned = false;

function firebaseApp(): App | null {
  if (getApps().length) return getApp();
  try {
    const path = process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim();
    const inline = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    if (!path && !inline) {
      if (!warned) { warned = true; console.warn('[push] FIREBASE_SERVICE_ACCOUNT_PATH absent : notifications push desactivees.'); }
      return null;
    }
    const account = JSON.parse(inline || readFileSync(path as string, 'utf8')) as ServiceAccount;
    return initializeApp({ credential: cert(account) });
  } catch (e) {
    if (!warned) { warned = true; console.error('[push] identifiants Firebase illisibles :', (e as Error).message); }
    return null;
  }
}

/** POST /push/tokens — j'enregistre CET appareil pour recevoir mes notifications. */
export async function registerPushToken(auth: OrganizationAuthContext, token: unknown, req: NextRequest, platform?: unknown): Promise<{ registered: true }> {
  if (!isPlausibleToken(token)) throw new AppError(400, 'VALIDATION_ERROR', 'Jeton de notification invalide.', { token: 'Jeton invalide.' });
  // Un meme navigateur partage par deux personnes : le jeton suit la derniere personne connectee.
  await PushTokenModel.findOneAndUpdate(
    { token },
    { $set: { userId: auth.userId, organizationId: auth.organizationId, platform: normalizePlatform(platform), userAgent: (req.headers.get('user-agent') ?? '').slice(0, 300) || null, lastSeenAt: new Date() } },
    { upsert: true },
  );
  return { registered: true };
}

/** DELETE /push/tokens — je ne veux plus de notifications sur CET appareil. */
export async function unregisterPushToken(auth: OrganizationAuthContext, token: unknown): Promise<{ removed: number }> {
  if (!isPlausibleToken(token)) throw new AppError(400, 'VALIDATION_ERROR', 'Jeton de notification invalide.', { token: 'Jeton invalide.' });
  const done = await PushTokenModel.deleteOne({ token, userId: auth.userId });
  return { removed: done.deletedCount };
}

/** Envoie un message à tous les appareils de ces personnes. Ne leve jamais d'erreur. */
async function sendToUsers(userIds: string[], message: PushMessage): Promise<void> {
  try {
    if (!userIds.length) return;
    const app = firebaseApp();
    if (!app) return;
    const rows = await PushTokenModel.find({ userId: { $in: userIds } }).lean();
    if (!rows.length) { console.log('[push] aucun appareil enregistre pour ce destinataire : rien envoye.'); return; }
    const webTokens = rows.filter((r) => (r.platform ?? 'web') !== 'android').map((r) => r.token);
    const androidTokens = rows.filter((r) => r.platform === 'android').map((r) => r.token);
    const messaging = getMessaging(app);
    const dead: string[] = [];
    const collectDead = (kind: string, tokens: string[], res: { responses: { success: boolean; error?: { code?: string } }[] }) => {
      res.responses.forEach((r, i) => { if (!r.success && isDeadTokenError(r.error?.code)) dead.push(tokens[i]); });
      // Journal d'envoi (sans jamais afficher de jeton) : permet de voir dans le terminal ce que Firebase a repondu.
      const failures = res.responses.flatMap((r) => (r.success ? [] : [r.error?.code ?? 'erreur']));
      console.log(`[push] ${kind} : ${res.responses.length - failures.length}/${res.responses.length} envoye(s)${failures.length ? ` - echecs : ${failures.join(', ')}` : ''}`);
    };
    // Navigateur : message « data » seul, c'est le service worker de l'appli qui l'affiche (une seule notification).
    if (webTokens.length) {
      collectDead('web', webTokens, await messaging.sendEachForMulticast({
        tokens: webTokens,
        data: { title: message.title, body: message.body, url: message.url },
        webpush: { headers: { Urgency: 'high', TTL: '86400' } },
      }));
    }
    // Application Android : message « notification » (affiche par Android meme appli fermee) + data pour le clic.
    if (androidTokens.length) {
      collectDead('android', androidTokens, await messaging.sendEachForMulticast({
        tokens: androidTokens,
        notification: { title: message.title, body: message.body },
        data: { title: message.title, body: message.body, url: message.url },
        android: { priority: 'high', ttl: 86400 * 1000, notification: { channelId: ANDROID_CHANNEL_ID } },
      }));
    }
    if (dead.length) await PushTokenModel.deleteMany({ token: { $in: dead } });
  } catch (e) {
    console.error('[push] envoi impossible :', (e as Error).message);
  }
}

/** Notifie une personne (par son affectation dans le restaurant). */
export async function notifyMembership(organizationId: string, membershipId: string, message: PushMessage): Promise<void> {
  try {
    const m = await MembershipModel.findOne({ _id: membershipId, organizationId, status: MembershipStatus.ACTIVE }).lean();
    if (m) await sendToUsers([String(m.userId)], message);
  } catch (e) {
    console.error('[push] destinataire introuvable :', (e as Error).message);
  }
}

/** Notifie le patron du restaurant (celui qui decide des conges). */
export async function notifyPatrons(organizationId: string, message: PushMessage): Promise<void> {
  try {
    const patrons = await MembershipModel.find({ organizationId, role: MembershipRole.PATRON, status: MembershipStatus.ACTIVE }).lean();
    await sendToUsers(patrons.map((m) => String(m.userId)), message);
  } catch (e) {
    console.error('[push] destinataires introuvables :', (e as Error).message);
  }
}
