import type { ClientSession } from 'mongoose';
import type { AuthContext } from '../lib/auth-context';
import { Errors } from '../lib/errors';
import { MembershipModel, MembershipStatus } from '../models/membership';
import { NotificationModel, type Notification, type NotificationType } from '../models/notification';
import { UserModel } from '../models/user';

/**
 * Module Notifications : ecriture (hooks metier) et lecture (routes equipe et
 * client). Deux reggles d'or :
 *   1. JAMAIS bloquant — chaque envoi est enveloppe en try/catch + console.warn :
 *      une panne de notification ne doit pas faire echouer une commande, un
 *      paiement ou une reservation ;
 *   2. Jamais de donnee privee en clair dans un fil d'un autre compte — la
 *      lecture est filtree par userId, et un id etranger rend un 404 (jamais
 *      un 403 qui confirmerait l'existence).
 */

export interface NotificationPayload {
  type: NotificationType;
  title: string;
  body: string;
  /** Lien interne relatif (ex. /commandes). */
  link?: string | null;
  /** Contexte organisation (null pour les notifications plateforme). */
  organizationId?: string | null;
}

export interface NotificationView {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  organizationId: string | null;
  readAt: string | null;
  createdAt: string;
}

type SessionOpts = { session?: ClientSession };

const warn = (err: unknown) => console.warn('[notifications] envoi impossible :', err instanceof Error ? err.message : err);

/** Insertion « best effort » pour une liste de destinataires deja resolus. */
async function fanout(userIds: string[], payload: NotificationPayload, opts?: SessionOpts): Promise<void> {
  if (userIds.length === 0) return;
  const docs = userIds.map((userId) => ({
    userId,
    organizationId: payload.organizationId ?? null,
    type: payload.type,
    title: payload.title,
    body: payload.body,
    link: payload.link ?? null,
    readAt: null,
    createdAt: new Date(),
  }));
  await NotificationModel.insertMany(docs, { ordered: false, session: opts?.session });
}

/** Notification a UN compte (client rattache a une commande, porteur d'une reservation...). */
export async function notifyUser(
  userId: string | null | undefined,
  payload: NotificationPayload,
  opts?: SessionOpts,
): Promise<void> {
  if (!userId) return;
  try {
    await fanout([userId], payload, opts);
  } catch (err) {
    warn(err);
  }
}

/** Notification a TOUS les membres actifs d'une organisation (une ligne par membre). */
export async function notifyOrgMembers(
  organizationId: string,
  payload: NotificationPayload,
  opts?: SessionOpts,
): Promise<void> {
  try {
    const rows = await MembershipModel.find({ organizationId, status: MembershipStatus.ACTIVE })
      .select('userId')
      .lean<{ userId: string }[]>()
      .session(opts?.session ?? null);
    await fanout([...new Set(rows.map((r) => r.userId))], { ...payload, organizationId }, opts);
  } catch (err) {
    warn(err);
  }
}

/** Notification a TOUS les administrateurs plateforme (inscriptions, signalements). */
export async function notifyPlatformAdmins(payload: NotificationPayload): Promise<void> {
  try {
    const admins = await UserModel.find({ isPlatformAdmin: true }).select('_id').lean<{ _id: string }[]>();
    await fanout(admins.map((a) => a._id), { ...payload, organizationId: null });
  } catch (err) {
    warn(err);
  }
}

function view(row: Notification): NotificationView {
  return {
    id: row._id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link ?? null,
    organizationId: row.organizationId ?? null,
    readAt: row.readAt ? new Date(row.readAt).toISOString() : null,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

/** Les 30 dernieres notifications DU compte + nombre non lues (badge de la cloche). */
export async function listForUser(
  auth: AuthContext,
): Promise<{ items: NotificationView[]; unreadCount: number }> {
  const [items, unreadCount] = await Promise.all([
    NotificationModel.find({ userId: auth.userId })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean<Notification[]>(),
    NotificationModel.countDocuments({ userId: auth.userId, readAt: null }),
  ]);
  return { items: items.map(view), unreadCount };
}

/**
 * Marque comme lues : ids fournis = ces notifications-la, sinon tout le non-lu.
 * Un id qui n'appartient pas au compte = 404 (jamais 403 : on n'avoue pas
 * l'existence d'une notification d'autrui).
 */
export async function markRead(auth: AuthContext, ids?: string[]): Promise<{ updated: number }> {
  const now = new Date();
  if (ids && ids.length > 0) {
    const unique = [...new Set(ids)];
    const res = await NotificationModel.updateMany(
      { _id: { $in: unique }, userId: auth.userId },
      { $set: { readAt: now } },
    );
    if (res.matchedCount !== unique.length) throw Errors.notFound('Notification introuvable.');
    return { updated: res.modifiedCount };
  }
  const res = await NotificationModel.updateMany({ userId: auth.userId, readAt: null }, { $set: { readAt: now } });
  return { updated: res.modifiedCount };
}
