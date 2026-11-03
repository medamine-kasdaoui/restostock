import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { AppError, Errors } from '../lib/errors';
import { loadEnv, primaryFrontendOrigin } from '../lib/env';
import { OrderPaymentMethod, PaymentStatus } from '../lib/order.enums';
import { OrderModel, type Order } from '../models/order';
import { NotificationType } from '../models/notification';
import { PaymentTransactionModel, PaymentTransactionStatus, type PaymentTransaction } from '../models/payment-transaction';
import { notifyUser } from './notifications';

/**
 * Paiement en ligne (espace client). Trois passerelles :
 * - 'mock'   : sandbox LOCALE (dev) — page /payment/mock/:reference, webhook
 *              signe HMAC-SHA256 ; jamais simulee en production ;
 * - 'konnect': sandbox Konnect (TND, montants en millimes) — le webhook Konnect
 *              n'etant PAS signe, l'authenticite est verifiee en REINTERROGEANT
 *              l'API Konnect avec la cle secrete (jamais cru sur parole).
 * - 'paymee' : Paymee (TND) — page hebergee et webhook verifie avec son
 *              checksum MD5 (token + statut + cle API), uniquement cote serveur.
 * AUCUNE donnee de carte ne transite par le serveur : la saisie se fait
 * uniquement sur la page hebergee de la passerelle.
 */

export type PaymentOutcome = 'SUCCEEDED' | 'FAILED' | 'PENDING';

const PROVIDER_DOWN = () =>
  new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'La passerelle de paiement est momentanément indisponible. Réessayez.');
const round = (v: number) => Math.round(v * 1000) / 1000;

/** Signature du webhook mock : HMAC-SHA256(payment_ref:status). */
export function signMockWebhook(paymentRef: string, status: 'success' | 'failed'): string {
  return createHmac('sha256', loadEnv().payment.webhookSecret).update(`${paymentRef}:${status}`).digest('hex');
}

/** TND en MILLIMES (x1000) ; autres devises en centimes (x100). */
function toMinorUnits(amount: number, currency: string): number {
  return Math.round(amount * (currency.toUpperCase() === 'TND' ? 1000 : 100));
}

// ---------------------------------------------------------------- Passerelle

async function konnectFetch(path: string, init?: RequestInit): Promise<Response> {
  const env = loadEnv();
  if (!env.payment.konnect.apiKey) {
    throw new AppError(503, 'PAYMENT_NOT_CONFIGURED', 'Le paiement en ligne n’est pas encore configuré sur ce site.');
  }
  return fetch(`${env.payment.konnect.baseUrl}${path}`, {
    ...init,
    headers: { 'x-api-key': env.payment.konnect.apiKey, 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  });
}

/** Appel Paymee : la cle API reste exclusivement sur le serveur. */
async function paymeeFetch(path: string, init?: RequestInit): Promise<Response> {
  const env = loadEnv();
  if (!env.payment.paymee.apiKey) {
    throw new AppError(503, 'PAYMENT_NOT_CONFIGURED', 'Le paiement Paymee n’est pas encore configuré sur ce site.');
  }
  return fetch(`${env.payment.paymee.baseUrl}${path}`, {
    ...init,
    headers: { Authorization: `Token ${env.payment.paymee.apiKey}`, 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  });
}

/** Statut Konnect -> issue interne. */
function mapKonnectStatus(raw: string | undefined, forWebhook: boolean): PaymentOutcome {
  if (raw === 'completed') return 'SUCCEEDED';
  // Webhook : une tentative a eu lieu, non completed = echec confirme.
  if (forWebhook && raw) return 'FAILED';
  return 'PENDING'; // polling : pas encore tranche, aucune ecriture
}

async function konnectPaymentStatus(providerReference: string, forWebhook: boolean): Promise<PaymentOutcome> {
  const res = await konnectFetch(`/payments/${encodeURIComponent(providerReference)}`);
  if (res.status === 404) return forWebhook ? 'FAILED' : 'PENDING';
  if (!res.ok) throw PROVIDER_DOWN();
  const body = (await res.json()) as { payment?: { status?: string } };
  return mapKonnectStatus(body?.payment?.status, forWebhook);
}

/** Ouvre le lien de paiement cote passerelle (avant toute ecriture en base). */
async function initOnProvider(input: {
  orderId: string;
  dailyNumber: number;
  amount: number;
  currency: string;
  customer: { email: string; firstName: string; lastName: string | null; phone: string | null };
  transactionId: string;
}): Promise<{ providerReference: string; payUrl: string }> {
  const env = loadEnv();

  if (env.payment.provider === 'konnect') {
    if (!env.payment.konnect.receiverWalletId) {
      throw new AppError(503, 'PAYMENT_NOT_CONFIGURED', 'Le paiement en ligne n’est pas encore configuré sur ce site.');
    }
    const origin = primaryFrontendOrigin();
    const res = await konnectFetch('/payments/init-payment', {
      method: 'POST',
      body: JSON.stringify({
        receiverWalletId: env.payment.konnect.receiverWalletId,
        token: input.currency.toUpperCase(),
        amount: toMinorUnits(input.amount, input.currency),
        type: 'immediate',
        description: `Commande n° ${input.dailyNumber}`,
        acceptedPaymentMethods: ['wallet', 'bank_card', 'e-DINAR'],
        lifespan: env.payment.lifespanMinutes,
        checkoutForm: false,
        firstName: input.customer.firstName,
        lastName: input.customer.lastName ?? undefined,
        email: input.customer.email,
        phoneNumber: input.customer.phone ?? undefined,
        orderId: input.orderId,
        webhook: env.payment.konnect.webhookUrl ?? `${origin}/api/public/payments/webhook`,
        successUrl: `${origin}/payment/success?txn=${input.transactionId}`,
        failUrl: `${origin}/payment/cancel?txn=${input.transactionId}`,
        theme: 'light',
      }),
    });
    if (!res.ok) {
      console.error(`Konnect init-payment: HTTP ${res.status}`);
      throw PROVIDER_DOWN();
    }
    const body = (await res.json()) as { payUrl?: string; paymentRef?: string };
    if (!body?.payUrl || !body?.paymentRef) throw PROVIDER_DOWN();
    return { providerReference: body.paymentRef, payUrl: body.payUrl };
  }

  if (env.payment.provider === 'paymee') {
    const origin = primaryFrontendOrigin();
    const res = await paymeeFetch('/payments/create', {
      method: 'POST',
      body: JSON.stringify({
        // Paymee attend un montant TND decimal, jamais des millimes.
        amount: round(input.amount),
        note: `Commande n° ${input.dailyNumber}`,
        first_name: input.customer.firstName,
        last_name: input.customer.lastName ?? input.customer.firstName,
        email: input.customer.email,
        phone: input.customer.phone ?? '',
        return_url: `${origin}/payment/success?txn=${encodeURIComponent(input.transactionId)}`,
        cancel_url: `${origin}/payment/cancel?txn=${encodeURIComponent(input.transactionId)}`,
        webhook_url: env.payment.paymee.webhookUrl ?? `${origin}/api/public/payments/webhook`,
        order_id: input.orderId,
      }),
    });
    const body = (await res.json().catch(() => null)) as { status?: boolean; data?: { token?: string; payment_url?: string } } | null;
    if (!res.ok || !body?.status || !body.data?.token || !body.data.payment_url) {
      console.error(`Paymee create payment: HTTP ${res.status}`);
      throw PROVIDER_DOWN();
    }
    return { providerReference: body.data.token, payUrl: body.data.payment_url };
  }

  // Mock (dev) : faux guichet local, aucun reseau.
  const providerReference = `MOCK-${randomUUID()}`;
  const payUrl = `${primaryFrontendOrigin()}/payment/mock/${providerReference}?txn=${input.transactionId}`;
  return { providerReference, payUrl };
}

// ---------------------------------------------------------------- Transaction

/** Vue transaction envoyee au navigateur (jamais de donnee de carte). */
export function paymentView(transaction: PaymentTransaction) {
  return {
    id: transaction._id,
    orderId: transaction.orderId,
    amount: transaction.amount,
    currency: transaction.currency,
    status: transaction.status,
    statusLabel:
      transaction.status === 'SUCCEEDED'
        ? 'Payée'
        : transaction.status === 'FAILED'
          ? 'Échouée'
          : transaction.status === 'EXPIRED'
            ? 'Expirée'
            : 'En attente de paiement',
    provider: transaction.provider,
    providerReference: transaction.providerReference,
    failureReason: transaction.failureReason ?? null,
    createdAt: transaction.createdAt,
    paidAt: transaction.paidAt ?? null,
  };
}

export interface OnlineCheckoutCustomer {
  customerId: string;
  email: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
}

/**
 * Commande PENDING deja creee -> transaction INITIATED + lien de paiement.
 * Idempotent par la commande : une tentative encore ouverte est re-pointee
 * vers le nouveau lien (l'ancien meurt avec sa propre duree de vie).
 */
export async function startOnlinePayment(
  order: { id: string; dailyNumber: number; total: number; currency: string; customerPhone?: string | null },
  customer: OnlineCheckoutCustomer,
): Promise<ReturnType<typeof paymentView> & { payUrl: string | null }> {
  const stored = await OrderModel.findById(order.id).lean<Order>();
  if (!stored) throw Errors.notFound('Commande introuvable.');
  if (stored.paymentStatus === PaymentStatus.PAID) {
    // Rejeu (double envoi) d'une commande deja reglee : on renvoie l'etat
    // existant au lieu de demander un second paiement.
    const settled = await PaymentTransactionModel.findOne({ orderId: order.id, status: PaymentTransactionStatus.SUCCEEDED })
      .lean<PaymentTransaction>();
    if (!settled) throw new AppError(409, 'ORDER_ALREADY_PAID', 'Cette commande est déjà réglée.');
    return { ...paymentView(settled), payUrl: null };
  }

  const open = await PaymentTransactionModel.findOne({ orderId: order.id, status: PaymentTransactionStatus.INITIATED }).lean<PaymentTransaction>();
  const newTransactionId = randomUUID();

  const initiation = await initOnProvider({
    orderId: order.id,
    dailyNumber: order.dailyNumber,
    amount: order.total,
    currency: order.currency,
    customer: { email: customer.email, firstName: customer.firstName, lastName: customer.lastName, phone: customer.phone ?? order.customerPhone ?? null },
    transactionId: open?._id ?? newTransactionId,
  });

  let transaction = open;
  if (transaction) {
    await PaymentTransactionModel.updateOne(
      { _id: transaction._id },
      { $set: { providerReference: initiation.providerReference, failureReason: null } },
    );
    transaction = (await PaymentTransactionModel.findById(transaction._id).lean<PaymentTransaction>()) ?? transaction;
  } else {
    try {
      await PaymentTransactionModel.create({
        _id: newTransactionId,
        organizationId: stored.organizationId,
        orderId: order.id,
        customerId: customer.customerId,
        amount: order.total,
        currency: order.currency,
        status: PaymentTransactionStatus.INITIATED,
        provider: loadEnv().payment.provider,
        providerReference: initiation.providerReference,
      });
      transaction = await PaymentTransactionModel.findById(newTransactionId).lean<PaymentTransaction>();
      if (!transaction) throw PROVIDER_DOWN();
    } catch (error) {
      // Double clic simultane : l'index unique (orderId, INITIATED) a gagne l'autre.
      if ((error as { code?: number }).code !== 11000) throw error;
      const raced = await PaymentTransactionModel.findOne({ orderId: order.id, status: PaymentTransactionStatus.INITIATED }).lean<PaymentTransaction>();
      if (!raced) throw new AppError(409, 'PAYMENT_RACE', 'Un paiement est déjà en cours pour cette commande. Réessayez.');
      await PaymentTransactionModel.updateOne({ _id: raced._id }, { $set: { providerReference: initiation.providerReference } });
      transaction = (await PaymentTransactionModel.findById(raced._id).lean<PaymentTransaction>()) ?? raced;
    }
  }

  return { ...paymentView(transaction), payUrl: initiation.payUrl };
}

/**
 * Confirmation idempotente (webhook verifie ou guichet mock) :
 * - seul le passage depuis INITIATED ecrit (webhook rejoue = no-op) ;
 * - un SUCCESS gagne toujours (l'argent est la verite) ;
 * - SUCCESS = paiement ONLINE pousse dans la commande (paymentStatus PAID).
 */
export async function confirmPaymentByReference(
  providerReference: string,
  outcome: 'SUCCEEDED' | 'FAILED',
  opts?: { reason?: string },
): Promise<{ transaction: PaymentTransaction | null; already: boolean }> {
  const set =
    outcome === 'SUCCEEDED'
      ? { status: PaymentTransactionStatus.SUCCEEDED, paidAt: new Date(), failureReason: null }
      : { status: PaymentTransactionStatus.FAILED, failureReason: opts?.reason ?? 'Paiement refusé par la passerelle.' };

  const filter =
    outcome === 'SUCCEEDED'
      ? { providerReference, status: { $ne: PaymentTransactionStatus.SUCCEEDED } }
      : { providerReference, status: PaymentTransactionStatus.INITIATED };

  const transaction = await PaymentTransactionModel.findOneAndUpdate(filter, { $set: set }, { new: true }).lean<PaymentTransaction>();
  if (!transaction) {
    const existing = await PaymentTransactionModel.findOne({ providerReference }).lean<PaymentTransaction>();
    return { transaction: existing, already: true };
  }

  if (outcome === 'SUCCEEDED') {
    await settleOrder(transaction);
    // Module Notifications : le client rattache recoit la confirmation de paiement.
    await notifyUser(transaction.customerId, {
      type: NotificationType.PAYMENT_SUCCEEDED,
      title: 'Paiement confirmé',
      body: `Votre paiement de ${transaction.amount} ${transaction.currency} a été confirmé.`,
      link: `/client/commandes/${transaction.orderId}`,
      organizationId: transaction.organizationId,
    });
  }
  return { transaction, already: false };
}

/** Alimente le sous-document paiement de la commande (methode ONLINE) et bascule paymentStatus. */
async function settleOrder(transaction: PaymentTransaction): Promise<void> {
  const payment = {
    _id: transaction._id,
    amount: transaction.amount,
    cashReceived: null,
    changeReturned: 0,
    method: OrderPaymentMethod.ONLINE,
    reversesPaymentId: null,
    reason: null,
    recordedByMembershipId: null,
    createdAt: new Date(),
  };

  // Mecanique optimiste : 3 tentatives en cas de modification simultanee.
  for (let attempt = 0; attempt < 3; attempt++) {
    const order = await OrderModel.findById(transaction.orderId).lean<Order>();
    if (!order) return; // commande purgee : la trace de paiement reste en base

    const own = order.payments.some((row) => row._id === transaction._id);
    const others = order.payments.filter((row) => row._id !== transaction._id);
    const paidAfter = round(others.reduce((sum, row) => sum + row.amount, 0) + transaction.amount);
    const paymentStatus: PaymentStatus =
      paidAfter <= 0 ? PaymentStatus.DUE : paidAfter + 0.0001 >= order.total ? PaymentStatus.PAID : PaymentStatus.PARTIAL;

    const update = own
      ? { $set: { paymentStatus }, $inc: { version: 1 } }
      : { $push: { payments: payment }, $set: { paymentStatus }, $inc: { version: 1 } };
    const updated = await OrderModel.findOneAndUpdate(
      { _id: order._id, organizationId: order.organizationId, version: order.version },
      update,
      { new: true },
    );
    if (updated) return;
  }
}

// ---------------------------------------------------------------- Verification

/**
 * Verifie l'authenticite d'un webhook recu et retourne l'issue.
 * - mock   : HMAC-SHA256 obligatoire (401 sinon) ;
 * - konnect: statut re-interroge aupres de l'API Konnect avec la cle secrete.
 * - paymee : checksum MD5 verifie avec la cle API, jamais avec une valeur client.
 * Le guichet mock passe par la MEME fonction : une seule voie de verification.
 */
export async function verifyWebhook(req: NextRequest): Promise<{ providerReference: string; outcome: PaymentOutcome }> {
  const env = loadEnv();
  if (env.payment.provider !== 'paymee') return verifyWebhookParams(new URL(req.url).searchParams);

  const query = Object.fromEntries(new URL(req.url).searchParams);
  let body: Record<string, unknown> = {};
  if (req.method !== 'GET') {
    const raw = await req.text();
    if (raw) {
      try { body = JSON.parse(raw) as Record<string, unknown>; }
      catch { body = Object.fromEntries(new URLSearchParams(raw)); }
    }
  }
  return verifyPaymeeWebhook({ ...query, ...body });
}

/** Verification a partir des parametres (query string du webhook). */
export async function verifyWebhookParams(params: URLSearchParams): Promise<{ providerReference: string; outcome: PaymentOutcome }> {
  const env = loadEnv();

  if (env.payment.provider === 'paymee') return verifyPaymeeWebhook(Object.fromEntries(params));

  const providerReference = params.get('payment_ref') ?? '';

  if (!providerReference) throw new AppError(400, 'INVALID_WEBHOOK_PAYLOAD', 'Paramètres de webhook invalides.');

  if (env.payment.provider === 'mock') {
    const status = params.get('status') ?? '';
    const signature = params.get('signature') ?? '';
    if (status !== 'success' && status !== 'failed') {
      throw new AppError(400, 'INVALID_WEBHOOK_PAYLOAD', 'Paramètres de webhook invalides.');
    }
    const expected = Buffer.from(signMockWebhook(providerReference, status), 'utf8');
    const given = Buffer.from(signature, 'utf8');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Signature du webhook invalide.');
    }
    return { providerReference, outcome: status === 'success' ? 'SUCCEEDED' : 'FAILED' };
  }

  const outcome = await konnectPaymentStatus(providerReference, true);
  return { providerReference, outcome };
}

/** Webhook Paymee : MD5(token + payment_status(1|0) + API token). */
function verifyPaymeeWebhook(payload: Record<string, unknown>): { providerReference: string; outcome: PaymentOutcome } {
  const env = loadEnv();
  const token = typeof payload.token === 'string' ? payload.token : '';
  const received = typeof payload.check_sum === 'string' ? payload.check_sum : '';
  const rawStatus = payload.payment_status;
  const succeeded = rawStatus === true || rawStatus === 1 || rawStatus === '1' || rawStatus === 'true';
  const failed = rawStatus === false || rawStatus === 0 || rawStatus === '0' || rawStatus === 'false';
  if (!token || !received || (!succeeded && !failed) || !env.payment.paymee.apiKey) {
    throw new AppError(400, 'INVALID_WEBHOOK_PAYLOAD', 'Webhook Paymee invalide.');
  }
  const expected = createHash('md5').update(`${token}${succeeded ? '1' : '0'}${env.payment.paymee.apiKey}`).digest('hex');
  const expectedBuffer = Buffer.from(expected, 'utf8');
  const receivedBuffer = Buffer.from(received, 'utf8');
  if (receivedBuffer.length !== expectedBuffer.length || !timingSafeEqual(receivedBuffer, expectedBuffer)) {
    throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Signature Paymee invalide.');
  }
  return { providerReference: token, outcome: succeeded ? 'SUCCEEDED' : 'FAILED' };
}

/** Repli de polling : etat cote passerelle (pages de retour, guichet mock). */
export async function fetchProviderStatus(providerReference: string, provider: 'mock' | 'konnect' | 'paymee'): Promise<PaymentOutcome> {
  if (provider === 'konnect') return konnectPaymentStatus(providerReference, false);
  if (provider === 'paymee') {
    // Paymee confirme le règlement par webhook signé dans son flux documenté.
    const txn = await PaymentTransactionModel.findOne({ providerReference, provider: 'paymee' }).select('status').lean();
    if (txn?.status === PaymentTransactionStatus.SUCCEEDED) return 'SUCCEEDED';
    if (txn?.status === PaymentTransactionStatus.FAILED) return 'FAILED';
    return 'PENDING';
  }
  const txn = await PaymentTransactionModel.findOne({ providerReference, provider: 'mock' }).select('status').lean();
  if (!txn) return 'PENDING';
  if (txn.status === PaymentTransactionStatus.SUCCEEDED) return 'SUCCEEDED';
  if (txn.status === PaymentTransactionStatus.FAILED) return 'FAILED';
  return 'PENDING';
}

/** Transaction pour les pages de retour — proprietaire exige (404 sinon). */
export async function getOwnedTransaction(customerId: string, id: string): Promise<PaymentTransaction> {
  const transaction = await PaymentTransactionModel.findById(id).lean<PaymentTransaction>();
  if (!transaction || transaction.customerId !== customerId) throw Errors.notFound('Paiement introuvable.');
  return transaction;
}

/**
 * Lecture pour /payment/success et /payment/cancel :
 * - expiration paresseuse du lien (lifespan depasse) ;
 * - repli de POLLING : si le webhook n'est pas encore arrive, on interroge
 *   la passerelle (konnect) pour confirmer sans attendre.
 */
export async function readTransactionForCustomer(customerId: string, id: string): Promise<PaymentTransaction> {
  let transaction = await getOwnedTransaction(customerId, id);

  if (transaction.status === PaymentTransactionStatus.INITIATED) {
    const lifespanMs = loadEnv().payment.lifespanMinutes * 60_000;
    if (transaction.createdAt.getTime() + lifespanMs < Date.now()) {
      await PaymentTransactionModel.updateOne(
        { _id: transaction._id, status: PaymentTransactionStatus.INITIATED },
        { $set: { status: PaymentTransactionStatus.EXPIRED, failureReason: 'Lien de paiement expiré.' } },
      );
      transaction = (await PaymentTransactionModel.findById(transaction._id).lean<PaymentTransaction>()) ?? transaction;
    } else if (transaction.provider === 'konnect') {
      try {
        const outcome = await konnectPaymentStatus(transaction.providerReference, false);
        if (outcome !== 'PENDING') {
          const result = await confirmPaymentByReference(
            transaction.providerReference,
            outcome === 'SUCCEEDED' ? 'SUCCEEDED' : 'FAILED',
            { reason: 'Paiement refusé par la passerelle.' },
          );
          transaction = result.transaction ?? transaction;
        }
      } catch {
        // Passerelle injoignable : on renvoie l'etat connu (le webhook completera).
      }
    }
  }
  return transaction;
}
