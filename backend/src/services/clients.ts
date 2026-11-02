import type { NextRequest } from 'next/server';
import type { AuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import { AuditAction } from '../lib/audit-actions';
import type { RegisterClientDto, UpdateProfileDto } from '../dto/client.dto';
import { recordAudit } from './audit';
import { hashPassword } from './password';
import { createSession, resolveSession } from './session';
import { me } from './auth';
import { view as orderView } from './orders';
import { OrderModel, type Order } from '../models/order';
import { UserModel, type User } from '../models/user';

/**
 * Espace client sur la table USERS existante : aucune collection dupliquee.
 * - inscription : meme bcrypt, meme session, accountType CLIENT ;
 * - un compte CLIENT n'a AUCUN membership => zero permission equipe ;
 * - les donnees client sont isolees par customerId : un client ne voit que
 *   ses propres commandes (404 pour les autres, jamais 403).
 */

/** Vue publique du compte client (jamais de hash ni de champ technique). */
function profileView(user: User) {
  return {
    id: user._id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone ?? null,
    address: user.address ?? null,
    accountType: user.accountType ?? 'CLIENT',
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt ?? null,
  };
}

/**
 * Inscription d'un client. Refuse un e-mail deja utilise (quelle que soit la
 * nature du compte) et ouvre immediatement une session client.
 */
export async function registerClient(dto: RegisterClientDto, req: NextRequest): Promise<{ body: Awaited<ReturnType<typeof me>>; token: string }> {
  const existing = await UserModel.findOne({ email: dto.email }).select('_id').lean();
  if (existing) throw new AppError(409, 'EMAIL_TAKEN', 'Un compte utilise déjà cette adresse e-mail.', { email: 'Adresse déjà utilisée.' });

  const passwordHash = await hashPassword(dto.password);
  let created: User;
  try {
    created = await UserModel.create({
      email: dto.email,
      passwordHash,
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone ?? null,
      address: dto.address ?? null,
      accountType: 'CLIENT',
      isPlatformAdmin: false,
      isActive: true,
      mustChangePassword: false,
      authVersion: 0,
    });
  } catch (error) {
    // Deux inscriptions simultanees : l'index unique sur l'e-mail a tranche.
    if ((error as { code?: number }).code === 11000) {
      throw new AppError(409, 'EMAIL_TAKEN', 'Un compte utilise déjà cette adresse e-mail.', { email: 'Adresse déjà utilisée.' });
    }
    throw error;
  }

  const { token } = await createSession(created._id, null, req, 0);
  const clientAuth = await resolveSession(token);
  if (!clientAuth || clientAuth === 'suspended') throw Errors.unauthenticated();

  await recordAudit({
    auth: clientAuth,
    organizationId: null,
    action: AuditAction.USER_CREATED,
    target: { type: 'USER', id: created._id, label: created.email },
    ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
  });

  return { body: await me(clientAuth), token };
}

/** Profil du client connecte. */
export async function getProfile(auth: AuthContext) {
  const user = await UserModel.findById(auth.userId).lean<User>();
  if (!user) throw Errors.unauthenticated();
  return profileView(user);
}

/** Mise a jour du profil (nom, telephone, adresse). L'e-mail n'est pas modifiable ici. */
export async function updateProfile(auth: AuthContext, dto: UpdateProfileDto) {
  const updated = await UserModel.findOneAndUpdate(
    { _id: auth.userId, accountType: 'CLIENT' },
    { $set: { firstName: dto.firstName, lastName: dto.lastName, phone: dto.phone ?? null, address: dto.address ?? null } },
    { new: true },
  ).lean<User>();
  if (!updated) throw Errors.notFound('Compte introuvable.');
  return profileView(updated);
}

/**
 * « Mes commandes » : uniquement les commandes rattachees au compte client.
 * Le tri et la pagination sont cote serveur ; aucune donnee d'un autre client
 * n'est jamais renvoyee.
 */
export async function listMyOrders(auth: AuthContext) {
  const items = await OrderModel.find({ customerId: auth.userId })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean<Order[]>();
  return { items: items.map((order) => clientOrderView(order)), total: items.length };
}

/**
 * Detail d'une commande. 404 si la commande appartient a un autre client ou a
 * une commande anonyme : on ne revele jamais l'existence d'autrui.
 */
export async function getMyOrder(auth: AuthContext, id: string) {
  const order = await OrderModel.findOne({ _id: id, customerId: auth.userId }).lean<Order>();
  if (!order) throw Errors.notFound('Commande introuvable.');
  return { order: clientOrderView(order) };
}

/** Commande vue par SON client : montants, lignes, statuts, paiements (aucune donnee d'equipage). */
function clientOrderView(order: Order) {
  const base = orderView(order, true);
  const { trackingToken: _tracking, ...rest } = base as Record<string, unknown> & { trackingToken?: string };
  return {
    ...rest,
    customerId: order.customerId,
    customerNote: order.customerNote ?? null,
    paymentChoice: order.paymentChoice ?? 'CASH_ON_DELIVERY',
    payments: (order.payments ?? []).map((payment) => ({
      id: payment._id,
      amount: payment.amount,
      method: payment.method,
      createdAt: payment.createdAt,
    })),
  };
}
