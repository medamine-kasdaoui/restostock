import type { QueryFilter } from 'mongoose';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { OrganizationAuthContext } from '../lib/auth-context';
import { AppError, Errors } from '../lib/errors';
import { DEMO_MENU } from '../lib/demo-menu';
import { createManualPickupCode, createPickupCode, hashManualPickupCode, hashPickupCode, verifyManualPickupCode, verifyPickupQrToken } from '../lib/pickup-code';
import { availableActions, ORDER_STATUS_LABELS, resolveTransition } from '../lib/order-state';
import {
  DeliveryStatus,
  IncidentStatus,
  LineStatus,
  OptionType,
  OrderChannel,
  OrderPaymentMethod,
  OrderStatus,
  PaymentChoice,
  PaymentStatus,
} from '../lib/order.enums';
import { clientIp } from '../lib/request-info';
import { loadEnv } from '../lib/env';
import { MembershipRole, OrganizationType, Permission } from '../lib/permissions';
import type {
  AssignDeliveryDto,
  CloseStaleOrderDto,
  CreateIncidentDto,
  CreatePublicOrderDto,
  OrdersQueryDto,
  OrderTransitionDto,
  RecordPaymentDto,
  ResolveIncidentDto,
} from '../dto/order.dto';
import { OrderCounterModel, OrderModel, type Order, type OrderCounter, type OrderLine, type OrderPayment } from '../models/order';
import { NotificationType } from '../models/notification';
import { DEFAULT_TIMEZONE, OrganizationModel, OrganizationStatus, type Organization } from '../models/organization';
import { Recipe } from '../models/production';
import { getProductionStock } from './production-stock';
import { RestaurantSettingsModel } from '../models/restaurant-settings';
import { MembershipModel } from '../models/membership';
import { UserModel } from '../models/user';
import { PublicRateLimitModel } from '../models/public-rate-limit';
import { recordAudit } from './audit';
import { findAvailableMenuItem, getMenuForOrganization } from './production-api';
import { notifyOrgMembers, notifyUser } from './notifications';
import { applyStockDelta, compatibleUnit, inStockTransaction, toBase, type RecipeUnit } from './production-stock';

/**
 * Module Commandes (port du backend d'equipe, travail de Rayhana).
 * - Partie publique : menu, creation de commande sans compte, suivi par lien prive.
 * - Partie personnel : file des commandes, transitions d'etat, encaissement, incidents.
 * Chaque requete du personnel est filtree par l'organisation de la session.
 */

/** Arrondi a 3 decimales (millimes du dinar). */
const round = (v: number) => Math.round(v * 1000) / 1000;

/** Permissions qui donnent acces a la liste et au detail des commandes. */
const VIEW_PERMISSIONS = [Permission.ORDERS_TAKE, Permission.ORDERS_KITCHEN, Permission.DELIVERY_HANDLE, Permission.PAYMENTS_RECORD];
const STALE_CLOSABLE_STATUSES = [OrderStatus.ACCEPTED, OrderStatus.IN_PREPARATION, OrderStatus.READY, OrderStatus.OUT_FOR_DELIVERY, OrderStatus.PAYMENT_RECONCILIATION];
const STALE_ACTIVE_STATUSES = [OrderStatus.PENDING, ...STALE_CLOSABLE_STATUSES];
const PICKUP_CODE_TTL_MS = Math.max(1, Number(process.env.PICKUP_CODE_TTL_MINUTES ?? 120)) * 60_000;
const MAX_FAILED_PICKUP_ATTEMPTS = 5;
const FINAL_FOR_PAYMENT = [
  OrderStatus.REJECTED,
  OrderStatus.EXPIRED,
  OrderStatus.CANCELLED_BEFORE_PREPARATION,
  OrderStatus.CANCELLED_AFTER_PREPARATION,
  OrderStatus.CLOSED_STALE,
];

const versionConflict = () =>
  Errors.conflict('ORDER_VERSION_CONFLICT', 'La commande a été modifiée ailleurs. Actualisez la liste.');
const invalid = (message: string, fields?: Record<string, string>) =>
  new AppError(400, 'VALIDATION_ERROR', message, fields);

/** Phrases de notification par statut envoyees au client rattache (module Notifications). */
const STATUS_NOTIFICATION_BODY: Partial<Record<OrderStatus, string>> = {
  [OrderStatus.ACCEPTED]: 'Le restaurant a accepté votre commande, elle passera en préparation.',
  [OrderStatus.IN_PREPARATION]: 'Votre commande est en cours de préparation.',
  [OrderStatus.READY]: 'Votre commande est prête, vous pouvez la récupérer.',
  [OrderStatus.OUT_FOR_DELIVERY]: 'Votre commande est en route vers vous.',
  [OrderStatus.COMPLETED]: 'Votre commande vous a été remise. Merci !',
  [OrderStatus.REJECTED]: 'Le restaurant n’a pas pu accepter votre commande.',
  [OrderStatus.CANCELLED_BEFORE_PREPARATION]: 'Votre commande a été annulée avant préparation.',
  [OrderStatus.CANCELLED_AFTER_PREPARATION]: 'Votre commande a été annulée.',
  [OrderStatus.EXPIRED]: 'Votre commande a expiré sans être validée.',
};

// ---------------------------------------------------------------- Partie publique

export async function publicMenu(slug: string) {
  const restaurant = await findRestaurant(slug);
  const settings = await RestaurantSettingsModel.findById(restaurant._id);
  const liveMenu = await getMenuForOrganization(restaurant._id);
  const hasRecipes = liveMenu.items.length > 0;
  return {
    restaurant: {
      id: restaurant._id,
      slug: restaurant.slug,
      name: restaurant.name,
      address: restaurant.address,
      phone: restaurant.phone,
    },
    currency: settings?.currency ?? liveMenu.currency ?? 'TND',
    categories: hasRecipes ? liveMenu.categories : [...new Set(DEMO_MENU.map((item) => item.category))],
    items: hasRecipes ? liveMenu.items : DEMO_MENU.map((item) => ({ ...item })),
    simulated: !hasRecipes,
  };
}

/**
 * Cree une commande depuis le menu public.
 * `opts.customerId` (espace client, compte de la table users) rattache la
 * commande au client : sans lui, la commande reste anonyme.
 */
export async function createPublicOrder(
  slug: string,
  dto: CreatePublicOrderDto,
  headerKey: string | undefined,
  opts?: { customerId?: string | null },
) {
  const restaurant = await findRestaurant(slug);
  const key = (headerKey ?? dto.idempotencyKey ?? '').trim();
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) {
    throw invalid('Une clé de commande valide est obligatoire.', { idempotencyKey: 'Clé obligatoire (8 à 64 caractères).' });
  }

  // Meme cle = meme commande : un double clic ou une reconnexion ne cree pas de doublon (CMD-03).
  // Un client ne peut jamais « rejouer » la cle (donnee privee) d'un AUTRE compte :
  // le filtre de repli est resserre sur le proprietaire tout en gardant les
  // identifiants de retrait du workflow de commande distant.
  const previous = await OrderModel.findOne({
    organizationId: restaurant._id,
    idempotencyKey: key,
    ...(opts?.customerId ? { customerId: opts.customerId } : {}),
  })
    .select('+pickupCodeHash +pickupQrHash')
    .lean<Order>();
  if (previous) return creationResult(previous, true);

  const phone = dto.customerPhone ?? '';
  if (dto.channel === OrderChannel.DELIVERY && (!phone || !dto.delivery?.address)) {
    throw invalid('Une adresse et un téléphone sont nécessaires pour la livraison.', { delivery: 'Adresse et téléphone obligatoires.' });
  }
  if (dto.channel === OrderChannel.TABLE && !dto.tableLabel) {
    throw invalid('Indiquez la table.', { tableLabel: 'La table est obligatoire.' });
  }

  // Prix recalcules par le serveur a partir du menu : le client n'envoie que des identifiants.
  const liveMenu = await getMenuForOrganization(restaurant._id);
  const lines: OrderLine[] = await Promise.all(dto.items.map(async (item) => {
    const dish = liveMenu.items.length
      ? await findAvailableMenuItem(restaurant._id, item.dishId)
      : DEMO_MENU.find((row) => row.id === item.dishId && row.available);
    if (!dish) throw invalid("Un plat de votre panier n'est plus disponible.", { items: 'Actualisez le menu puis réessayez.' });
    const options: OrderLine['options'] = [];
    for (const extraId of item.extraIds ?? []) {
      const extra = dish.extras.find((option: { id: string; label: string; price: number }) => option.id === extraId);
      if (!extra) throw invalid('Supplément invalide.');
      options.push({ label: extra.label, type: OptionType.EXTRA, priceDelta: extra.price });
    }
    for (const removal of item.removals ?? []) {
      if (!dish.removals.includes(removal)) throw invalid('Ingrédient à retirer invalide.');
      options.push({ label: removal, type: OptionType.REMOVAL, priceDelta: 0 });
    }
    const unitPrice = round(dish.price + options.reduce((sum, option) => sum + option.priceDelta, 0));
    return {
      _id: randomUUID(),
      dishId: dish.id,
      dishNameSnapshot: dish.name,
      unitPrice,
      quantity: item.quantity,
      lineTotal: round(unitPrice * item.quantity),
      status: LineStatus.TODO,
      options,
      notes: item.notes || null,
    };
  }));

  const settings = await RestaurantSettingsModel.findById(restaurant._id);
  const subtotal = round(lines.reduce((sum, line) => sum + line.lineTotal, 0));
  const deliveryFee = dto.channel === OrderChannel.DELIVERY ? round(Number(settings?.deliveryFee ?? 0)) : 0;
  const now = new Date();
  const businessDate = businessDateOf(now, settings?.timezone ?? DEFAULT_TIMEZONE);
  const dailyNumber = await nextDailyNumber(restaurant._id, businessDate);
  const orderId = randomUUID();
  const pickupCode = dto.channel === OrderChannel.DELIVERY ? null : createManualPickupCode(orderId);
  const pickupQrToken = dto.channel === OrderChannel.DELIVERY ? null : createPickupCode(orderId);

  try {
    const created = await OrderModel.create({
      _id: orderId,
      organizationId: restaurant._id,
      channel: dto.channel,
      status: OrderStatus.PENDING,
      paymentStatus: PaymentStatus.DUE,
      businessDate,
      dailyNumber,
      subtotal,
      deliveryFee,
      total: round(subtotal + deliveryFee),
      currency: settings?.currency ?? 'TND',
      customerName: dto.customerName || null,
      customerPhone: phone || null,
      customerId: opts?.customerId ?? null,
      customerNote: dto.customerNote || null,
      paymentChoice: dto.paymentChoice ?? PaymentChoice.CASH_ON_DELIVERY,
      tableLabel: dto.tableLabel || null,
      desiredTime: dto.desiredTime ? new Date(dto.desiredTime) : null,
      lines,
      events: [
        {
          fromStatus: null,
          toStatus: OrderStatus.PENDING,
          action: 'created',
          actorMembershipId: null,
          actorRole: 'CUSTOMER',
          reason: null,
          createdAt: now,
        },
      ],
      delivery:
        dto.channel === OrderChannel.DELIVERY
          ? {
              address: dto.delivery!.address,
              zone: dto.delivery?.zone || null,
              contactPhone: phone,
              status: DeliveryStatus.WAITING,
              driverMembershipId: null,
            }
          : null,
      trackingToken: randomBytes(24).toString('base64url'),
      idempotencyKey: key,
      pickupCodeHash: pickupCode ? hashManualPickupCode(orderId, pickupCode) : null,
      pickupQrHash: pickupQrToken ? hashPickupCode(pickupQrToken) : null,
      estimatedPreparationMinutes: loadEnv().orderDefaultPreparationMinutes,
      estimateSource: 'STANDARD',
      version: 1,
    });
    // Module Notifications (best effort) : l'equipe de la salle voit la
    // nouvelle commande, le client rattache recoit sa confirmation.
    const total = round(subtotal + deliveryFee);
    await notifyOrgMembers(restaurant._id, {
      type: NotificationType.ORDER_CREATED,
      title: `Nouvelle commande n°${dailyNumber}`,
      body: `${lines.length} article${lines.length > 1 ? 's' : ''} · ${total} ${settings?.currency ?? 'TND'}`,
      link: '/commandes',
      organizationId: restaurant._id,
    });
    await notifyUser(opts?.customerId, {
      type: NotificationType.ORDER_CREATED,
      title: `Commande n°${dailyNumber} enregistrée`,
      body: 'Votre commande a bien été transmise au restaurant.',
      link: `/client/commandes/${orderId}`,
      organizationId: restaurant._id,
    });

    // Une commande publique n'expose pas les identifiants de retrait : ils
    // restent consultables dans le suivi prive de la commande.
    return { ...creationResult(created.toObject(), false), pickupCode: null, pickupQrToken: null, pickupCodeExpiresAt: null };
  } catch (err) {
    // Deux envois simultanes avec la meme cle : l'index unique n'en garde qu'un.
    if ((err as { code?: number }).code === 11000) {
      const replay = await OrderModel.findOne({
        organizationId: restaurant._id,
        idempotencyKey: key,
        ...(opts?.customerId ? { customerId: opts.customerId } : {}),
      })
        .select('+pickupCodeHash +pickupQrHash')
        .lean<Order>();
      if (replay) return creationResult(replay, true);
      throw Errors.conflict('ORDER_NUMBER_CONFLICT', 'Le numéro de commande est en cours de création. Réessayez.');
    }
    throw err;
  }
}

export async function track(token: string) {
  const order = await OrderModel.findOne({ trackingToken: token }).select('+pickupCodeHash +pickupQrHash').lean<Order>();
  if (!order) throw Errors.notFound('Commande introuvable.');
  return { order: view(order), ...pickupCredentials(order) };
}

// ---------------------------------------------------------------- Partie personnel

export async function list(auth: OrganizationAuthContext, query: OrdersQueryDto) {
  assertRestaurant(auth);
  assertAny(auth, VIEW_PERMISSIONS);
  await expirePending(auth.organizationId);

  const settings = await RestaurantSettingsModel.findById(auth.organizationId).lean();
  const today = businessDateOf(new Date(), settings?.timezone ?? DEFAULT_TIMEZONE);
  const filter: Record<string, unknown> = {
    organizationId: auth.organizationId,
    $nor: [{ businessDate: { $lt: today }, status: { $in: STALE_ACTIVE_STATUSES } }],
  };
  if (auth.role === MembershipRole.PATRON) {
    if (query.status) filter.status = query.status;
  } else if (auth.role === MembershipRole.CAISSIER) {
    filter.channel = { $ne: OrderChannel.DELIVERY };
    if (query.status) filter.status = query.status;
  } else if (auth.role === MembershipRole.LIVREUR) {
    filter.channel = OrderChannel.DELIVERY;
    filter['delivery.driverMembershipId'] = auth.membershipId;
  } else if (auth.role === MembershipRole.CHEF) {
    filter.status = { $in: [OrderStatus.ACCEPTED, OrderStatus.IN_PREPARATION, OrderStatus.READY, OrderStatus.CANCELLED_AFTER_PREPARATION] };
  } else {
    throw Errors.forbidden();
  }
  const items = await OrderModel.find(filter).sort({ createdAt: -1 }).limit(query.limit).lean<Order[]>();
  const restaurant = await OrganizationModel.findById(auth.organizationId).lean<Organization>();
  return {
    items: items.map((item) => staffOrderView(item, auth)),
    total: items.length,
    defaultPreparationMinutes: loadEnv().orderDefaultPreparationMinutes,
    menuUrl: restaurant?.slug ? `/m/${restaurant.slug}` : null,
  };
}

export async function get(auth: OrganizationAuthContext, id: string) {
  assertRestaurant(auth);
  assertAny(auth, VIEW_PERMISSIONS);
  return { order: staffOrderView(await findInOrganization(auth, id), auth) };
}

export async function listToClose(auth: OrganizationAuthContext, limit: number) {
  assertRestaurant(auth);
  assertAny(auth, [Permission.ORDERS_CLOSE_STALE]);
  const settings = await RestaurantSettingsModel.findById(auth.organizationId).lean();
  const today = businessDateOf(new Date(), settings?.timezone ?? DEFAULT_TIMEZONE);
  const filter: Record<string, unknown> = {
    organizationId: auth.organizationId,
    businessDate: { $lt: today },
    status: { $in: STALE_CLOSABLE_STATUSES },
  };
  if (auth.role === MembershipRole.CAISSIER) filter.channel = { $ne: OrderChannel.DELIVERY };
  const items = await OrderModel.find(filter).sort({ businessDate: 1, createdAt: 1 }).limit(limit).lean<Order[]>();
  return { items: items.map((item) => staffOrderView(item, auth)), total: items.length };
}

export async function deliveryAssignmentOptions(auth: OrganizationAuthContext) {
  assertRestaurant(auth);
  assertAny(auth, [Permission.DELIVERY_ASSIGN]);
  const memberships = await MembershipModel.find({
    organizationId: auth.organizationId,
    role: MembershipRole.LIVREUR,
    status: 'ACTIVE',
  }).sort({ createdAt: 1 }).lean();
  const users = await UserModel.find({ _id: { $in: memberships.map((row) => row.userId) }, isActive: true })
    .select('_id firstName lastName').lean();
  const userById = new Map(users.map((user) => [user._id, user]));
  return {
    couriers: memberships.flatMap((membership) => {
      const user = userById.get(membership.userId);
      return user ? [{ membershipId: membership._id, name: `${user.firstName} ${user.lastName}`.trim() }] : [];
    }),
  };
}

export async function assignDelivery(auth: OrganizationAuthContext, id: string, dto: AssignDeliveryDto, req: NextRequest) {
  assertRestaurant(auth);
  assertAny(auth, [Permission.DELIVERY_ASSIGN]);
  const order = await OrderModel.findOne({
    _id: id,
    organizationId: auth.organizationId,
    channel: OrderChannel.DELIVERY,
    status: { $in: [OrderStatus.ACCEPTED, OrderStatus.IN_PREPARATION, OrderStatus.READY] },
  }).lean<Order>();
  if (!order) throw Errors.notFound('Commande de livraison affectable introuvable.');
  const courier = await MembershipModel.findOne({
    _id: dto.membershipId,
    organizationId: auth.organizationId,
    role: MembershipRole.LIVREUR,
    status: 'ACTIVE',
  }).lean();
  if (!courier) throw invalid('Le livreur doit avoir un compte actif dans ce restaurant.');
  const updated = await OrderModel.findOneAndUpdate(
    { _id: order._id, organizationId: auth.organizationId, version: order.version },
    { $set: { 'delivery.driverMembershipId': courier._id, 'delivery.status': DeliveryStatus.ASSIGNED }, $inc: { version: 1 } },
    { returnDocument: 'after' },
  ).lean<Order>();
  if (!updated) throw versionConflict();
  await recordAudit({
    auth, organizationId: auth.organizationId, action: 'ORDER_DELIVERY_ASSIGNED',
    target: { type: 'ORDER', id: updated._id, label: `Commande n° ${updated.dailyNumber}` },
    details: { courierMembershipId: courier._id }, ip: clientIp(req),
  });
  return { order: staffOrderView(updated, auth) };
}

export async function closeStaleOrder(auth: OrganizationAuthContext, id: string, dto: CloseStaleOrderDto, req: NextRequest) {
  assertRestaurant(auth);
  assertAny(auth, [Permission.ORDERS_CLOSE_STALE]);
  const order = await findInOrganization(auth, id);
  const settings = await RestaurantSettingsModel.findById(auth.organizationId).lean();
  const today = businessDateOf(new Date(), settings?.timezone ?? DEFAULT_TIMEZONE);
  const reason = dto.reason.trim().replace(/\s+/g, ' ');
  if (Array.from(reason).length < 10 || Array.from(reason).length > 500) {
    throw invalid('Le motif de clôture doit contenir de 10 à 500 caractères après normalisation des espaces.');
  }
  if (!(order.businessDate < today) || !STALE_CLOSABLE_STATUSES.includes(order.status)) {
    throw Errors.conflict('ORDER_NOT_STALE', 'Seule une commande active d’un jour précédent peut être clôturée.');
  }
  const at = new Date();
  const updated = await OrderModel.findOneAndUpdate(
    { _id: order._id, organizationId: auth.organizationId, businessDate: { $lt: today }, status: { $in: STALE_CLOSABLE_STATUSES }, version: order.version },
    {
      $set: { status: OrderStatus.CLOSED_STALE, closedAt: at, closureReason: reason },
      $push: { events: { fromStatus: order.status, toStatus: OrderStatus.CLOSED_STALE, action: 'close_stale', actorMembershipId: auth.membershipId, actorRole: auth.role, reason, createdAt: at } },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean<Order>();
  if (!updated) throw versionConflict();
  await recordAudit({
    auth, organizationId: auth.organizationId, action: 'ORDER_CLOSED_STALE',
    target: { type: 'ORDER', id: updated._id, label: `Commande n° ${updated.dailyNumber}` },
    details: { from: order.status, reason }, ip: clientIp(req),
  });
  return { order: staffOrderView(updated, auth) };
}

export async function transition(auth: OrganizationAuthContext, id: string, dto: OrderTransitionDto, req: NextRequest) {
  assertRestaurant(auth);
  const order = await findInOrganization(auth, id, true);
  if (dto.action === 'expire') throw Errors.forbidden("L'expiration est exécutée automatiquement par le système.");
  // Preparation bloque tant que le paiement EN LIGNE n'est pas confirme.
  // Le reglement en especes (CASH_ON_DELIVERY) est percu plus tard : la
  // preparation peut demarrer, le paiement reste DUE jusqu a l encaissement.
  const paidLater = order.paymentChoice === PaymentChoice.CASH_ON_DELIVERY;
  if (dto.action === 'start' && order.paymentStatus !== PaymentStatus.PAID && !paidLater) {
    throw new AppError(409, 'PAYMENT_REQUIRED_BEFORE_PREPARATION', 'La commande doit être entièrement payée avant de démarrer sa préparation.');
  }

  const rule = resolveTransition(order.status, dto.action, order.channel);
  if (rule.permission) assertAny(auth, [rule.permission]);
  let reason = dto.reason ?? '';
  if (dto.action === 'reject' && dto.reasonCode) {
    if (dto.reasonCode === 'OTHER') {
      reason = (dto.reasonText ?? '').trim().replace(/\s+/g, ' ');
      if (Array.from(reason).length < 10 || Array.from(reason).length > 492) {
        throw invalid('Précisez le motif du refus (10 à 492 caractères).');
      }
    } else {
      reason = dto.reasonCode === 'STOCK_OUT' ? 'Rupture de stock' : 'Restaurant fermé';
    }
  }
  if (rule.requiresReason && !reason) throw invalid('Le motif est obligatoire.', { reason: 'Saisissez un motif.' });

  const pickupHandover = dto.action === 'handover' && order.channel !== OrderChannel.DELIVERY;
  if (pickupHandover) {
    const expiry = pickupCodeExpiry(order);
    const valid = !!expiry && expiry.getTime() > Date.now() && (
      verifyManualPickupCode(order._id, dto.pickupCode, order.pickupCodeHash)
      || verifyPickupQrToken(order._id, dto.pickupCode, order.pickupQrHash ?? order.pickupCodeHash)
    );
    if (!valid) {
      if (expiry) {
        const retryAfter = await recordFailedPickupAttempt(order._id, expiry);
        if (retryAfter) throw Errors.tooManyAttempts(Math.ceil(retryAfter / 60));
      }
      throw new AppError(400, 'PICKUP_CODE_INVALID', 'Le code ou QR de retrait est invalide, expiré ou déjà utilisé.');
    }
  }
  if (dto.action === 'dispatch' && !order.delivery?.driverMembershipId) {
    throw Errors.conflict('DELIVERY_NOT_ASSIGNED', 'Affectez un livreur avant de démarrer la livraison.');
  }

  const at = new Date();
  const sets: Record<string, unknown> = { status: rule.to };
  if (dto.action === 'accept') sets.acceptedAt = at;
  if (dto.action === 'start') sets['lines.$[].status'] = LineStatus.IN_PROGRESS;
  if (dto.action === 'ready') {
    sets.readyAt = at;
    sets['lines.$[].status'] = LineStatus.DONE;
    if (order.channel !== OrderChannel.DELIVERY) {
      const manualCode = createManualPickupCode(order._id);
      const qrToken = createPickupCode(order._id);
      sets.pickupCodeHash = hashManualPickupCode(order._id, manualCode);
      sets.pickupQrHash = hashPickupCode(qrToken);
      sets.pickupCodeExpiresAt = new Date(at.getTime() + PICKUP_CODE_TTL_MS);
    }
  }
  if (dto.action === 'cancel' || dto.action === 'reject') sets.cancelReason = reason;
  if (dto.action === 'reject' && dto.reasonCode) {
    sets.rejectionReasonCode = dto.reasonCode;
    sets.rejectionReasonText = dto.reasonCode === 'OTHER' ? reason : null;
  }
  if (rule.to === OrderStatus.COMPLETED) sets.completedAt = at;
  if (dto.action === 'dispatch' && order.delivery) {
    sets['delivery.status'] = DeliveryStatus.PICKED_UP;
  }
  if (dto.action === 'deliver' && order.delivery) sets['delivery.status'] = DeliveryStatus.DELIVERED;
  if (pickupHandover) {
    // Le code est efface : un second scan est refuse (usage unique).
    sets.pickupClaimedAt = at;
    sets.pickupClaimedByMembershipId = auth.membershipId;
    sets.pickupCodeHash = null;
    sets.pickupQrHash = null;
  }

  // Mise a jour conditionnelle : si un collegue a modifie la commande entre-temps, la version
  // ne correspond plus et rien n'est ecrit (pas d'ecrasement silencieux).
  const orderFilter = {
    _id: order._id,
    organizationId: auth.organizationId,
    status: order.status,
    version: order.version,
    ...(pickupHandover ? { pickupClaimedAt: null } : {}),
  };
  const orderUpdate = {
    $set: sets,
    $push: {
      events: {
        fromStatus: order.status,
        toStatus: rule.to,
        action: dto.action,
        actorMembershipId: auth.membershipId,
        actorRole: auth.role,
        reason: reason || null,
        createdAt: at,
      },
    },
    $inc: { version: 1 },
  };
  let updated: Order | null;
  let stockConsumption: { ingredientLines: number; recipes: number } | undefined;
  if (dto.action === 'start') {
    try {
      const result = await inStockTransaction(async (session) => {
        let ingredientLines = 0;
        let recipeCount = 0;
        for (const [lineIndex, line] of order.lines.entries()) {
          // Les anciens plats de démonstration n'ont pas de recette liée au stock.
          if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(line.dishId)) continue;
          const recipe = await Recipe.findOne({ _id: line.dishId, organizationId: auth.organizationId }).session(session).lean<any>();
          if (!recipe) {
            throw Object.assign(new Error(`La recette « ${line.dishNameSnapshot} » n’existe plus. Actualisez le menu avant de démarrer.`), { code: 'ORDER_RECIPE_NOT_FOUND' });
          }
          recipeCount += 1;
          const requiredByStock = new Map<string, { quantity: number; unit: RecipeUnit; itemName: string }>();
          for (const ingredient of recipe.ingredients ?? []) {
            const stockItemId = String(ingredient.stockItemId);
            const unit = String(ingredient.unit) as RecipeUnit;
            const quantity = toBase(Number(ingredient.quantity) * Number(line.quantity) / Number(recipe.yieldPortions), unit).quantity;
            const current = requiredByStock.get(stockItemId);
            requiredByStock.set(stockItemId, {
              quantity: Math.round(((current?.quantity ?? 0) + quantity) * 1000) / 1000,
              unit,
              itemName: current?.itemName ?? recipe.name,
            });
          }
          for (const [stockItemId, requirement] of requiredByStock) {
            const stock = await getProductionStock(auth.organizationId, stockItemId, session);
            if (!stock || !compatibleUnit(requirement.unit, stock.baseUnit)) {
              throw Object.assign(new Error(`Vérifiez l’ingrédient « ${stock?.name ?? requirement.itemName} » de la recette « ${recipe.name} ».`), { code: 'ORDER_RECIPE_INGREDIENT_INVALID' });
            }
            await applyStockDelta({
              organizationId: auth.organizationId,
              stockItemId,
              delta: -requirement.quantity,
              kind: 'PRODUCTION',
              sourceId: `order:${order._id}:${line._id ?? lineIndex}`,
              membershipId: auth.membershipId,
              note: `Commande n° ${order.dailyNumber} · ${recipe.name}`,
              session,
            });
            ingredientLines += 1;
          }
        }
        const changed = await OrderModel.findOneAndUpdate(orderFilter, orderUpdate, { returnDocument: 'after', session }).lean<Order>();
        if (!changed) throw Object.assign(new Error('La commande a été modifiée ailleurs. Actualisez la liste.'), { code: 'ORDER_VERSION_CONFLICT' });
        return { order: changed, stockConsumption: { ingredientLines, recipes: recipeCount } };
      });
      updated = result.order;
      stockConsumption = result.stockConsumption;
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
      if (['STOCK_INSUFFICIENT', 'STOCK_ITEM_NOT_FOUND', 'STOCK_VERSION_CONFLICT', 'ORDER_RECIPE_NOT_FOUND', 'ORDER_RECIPE_INGREDIENT_INVALID', 'ORDER_VERSION_CONFLICT'].includes(code)) {
        throw new AppError(409, code, error instanceof Error ? error.message : 'Impossible de démarrer la préparation. Vérifiez le stock et la recette.');
      }
      throw error;
    }
  } else {
    updated = await OrderModel.findOneAndUpdate(orderFilter, orderUpdate, { returnDocument: 'after' }).lean<Order>();
  }
  if (!updated) throw versionConflict();

  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: `ORDER_${dto.action.toUpperCase()}`,
    target: { type: 'ORDER', id: updated._id, label: `Commande n° ${updated.dailyNumber}` },
    details: { from: order.status, to: updated.status, reason: reason || null },
    ip: clientIp(req),
  });
  // Module Notifications : le client rattache suit chaque changement de statut.
  const statusBody = STATUS_NOTIFICATION_BODY[updated.status];
  if (updated.customerId && statusBody) {
    await notifyUser(updated.customerId, {
      type: NotificationType.ORDER_STATUS,
      title: `Commande n°${updated.dailyNumber} · ${ORDER_STATUS_LABELS[updated.status] ?? updated.status}`,
      body: statusBody,
      link: `/client/commandes/${updated._id}`,
      organizationId: auth.organizationId,
    });
  }

  return { order: staffOrderView(updated, auth), ...(stockConsumption ? { stockConsumption } : {}) };
}

export async function recordPayment(auth: OrganizationAuthContext, id: string, dto: RecordPaymentDto, req: NextRequest) {
  assertRestaurant(auth);
  const order = await findInOrganization(auth, id);
  const isAssignedCourierPayment = auth.role === MembershipRole.LIVREUR
    && auth.permissions.includes(Permission.DELIVERY_HANDLE)
    && order.status === OrderStatus.OUT_FOR_DELIVERY
    && order.delivery?.driverMembershipId === auth.membershipId;
  const prior = dto.idempotencyKey ? order.payments.find(p => p._id === dto.idempotencyKey) : undefined;
  if (prior) return { order: view(order, true), payment: prior, changeReturned: prior.changeReturned };
  const reason = dto.reason ?? '';
  const paidBefore = order.payments.reduce((sum, p) => sum + p.amount, 0);

  let payment: OrderPayment;
  if (dto.reversesPaymentId) {
    assertAny(auth, [Permission.PAYMENTS_CORRECT]);
    // Correction : jamais de suppression, une ecriture inverse motivee (RG-05).
    const original = order.payments.find((p) => p._id === dto.reversesPaymentId && !p.reversesPaymentId);
    const alreadyReversed = order.payments.some((p) => p.reversesPaymentId === dto.reversesPaymentId);
    if (!original || !reason || alreadyReversed) {
      throw new AppError(400, 'PAYMENT_CORRECTION_INVALID', 'Une correction exige un paiement existant, non corrigé, et un motif.');
    }
    payment = {
      _id: dto.idempotencyKey ?? randomUUID(),
      amount: -Math.abs(original.amount),
      cashReceived: null,
      changeReturned: 0,
      method: OrderPaymentMethod.CASH,
      reversesPaymentId: original._id,
      reason,
      recordedByMembershipId: auth.membershipId,
      createdAt: new Date(),
    };
  } else {
    if (!isAssignedCourierPayment) assertAny(auth, [Permission.PAYMENTS_RECORD]);
    if (FINAL_FOR_PAYMENT.includes(order.status)) throw Errors.conflict('ORDER_STATE_INVALID', 'Cette commande ne peut plus être encaissée.');
    if (!dto.cashReceived) throw invalid('Saisissez un montant en espèces valide.', { cashReceived: 'Montant obligatoire.' });
    const remaining = round(Math.max(0, order.total - paidBefore));
    if (!remaining) throw Errors.conflict('PAYMENT_ALREADY_SETTLED', 'Cette commande est déjà réglée.');
    const applied = Math.min(dto.cashReceived, remaining);
    payment = {
      _id: dto.idempotencyKey ?? randomUUID(),
      amount: applied,
      cashReceived: dto.cashReceived,
      changeReturned: round(dto.cashReceived - applied),
      method: OrderPaymentMethod.CASH,
      reversesPaymentId: null,
      reason: null,
      recordedByMembershipId: auth.membershipId,
      createdAt: new Date(),
    };
  }

  const paidAfter = round(paidBefore + payment.amount);
  const paymentStatus =
    paidAfter <= 0 ? PaymentStatus.DUE : paidAfter + 0.0001 >= order.total ? PaymentStatus.PAID : PaymentStatus.PARTIAL;
  const reconciledAt = new Date();
  const reconciled = !dto.reversesPaymentId
    && order.status === OrderStatus.PAYMENT_RECONCILIATION
    && paymentStatus === PaymentStatus.PAID;
  const update: Record<string, unknown> = {
    $push: { payments: payment },
    $set: {
      paymentStatus,
      ...(reconciled ? { status: OrderStatus.COMPLETED, completedAt: reconciledAt } : {}),
    },
    $inc: { version: 1 },
  };
  if (reconciled) {
    update.$push = {
      payments: payment,
      events: {
        fromStatus: OrderStatus.PAYMENT_RECONCILIATION,
        toStatus: OrderStatus.COMPLETED,
        action: 'payment_reconciled',
        actorMembershipId: auth.membershipId,
        actorRole: auth.role,
        reason: null,
        createdAt: reconciledAt,
      },
    };
  }
  const updated = await OrderModel.findOneAndUpdate(
    { _id: order._id, organizationId: auth.organizationId, version: order.version },
    update,
    { returnDocument: 'after' },
  ).lean<Order>();
  if (!updated) throw versionConflict();

  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: dto.reversesPaymentId ? 'ORDER_PAYMENT_CORRECTED' : 'ORDER_PAYMENT_RECORDED',
    target: { type: 'ORDER', id: updated._id, label: `Commande n° ${updated.dailyNumber}` },
    details: { amount: payment.amount, reason: reason || null },
    ip: clientIp(req),
  });
  return { order: staffOrderView(updated, auth), payment, changeReturned: payment.changeReturned };
}

export async function createIncident(auth: OrganizationAuthContext, id: string, dto: CreateIncidentDto, req: NextRequest) {
  assertRestaurant(auth);
  assertAny(auth, [Permission.ORDERS_INCIDENTS_REPORT]);
  const order = await findInOrganization(auth, id);
  const incident = {
    _id: randomUUID(),
    type: dto.type,
    description: dto.description,
    status: IncidentStatus.OPEN,
    resolution: null,
    createdByMembershipId: auth.membershipId,
    createdAt: new Date(),
    resolvedAt: null,
  };
  const updated = await OrderModel.findOneAndUpdate(
    { _id: order._id, organizationId: auth.organizationId, version: order.version },
    { $push: { incidents: incident }, $inc: { version: 1 } },
    { returnDocument: 'after' },
  ).lean<Order>();
  if (!updated) throw versionConflict();
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: 'ORDER_INCIDENT_CREATED',
    target: { type: 'ORDER', id: updated._id, label: `Commande n° ${updated.dailyNumber}` },
    details: { type: incident.type, description: incident.description },
    ip: clientIp(req),
  });
  return { order: staffOrderView(updated, auth) };
}

export async function resolveIncident(
  auth: OrganizationAuthContext,
  id: string,
  incidentId: string,
  dto: ResolveIncidentDto,
  req: NextRequest,
) {
  assertRestaurant(auth);
  assertAny(auth, [Permission.ORDERS_INCIDENTS_RESOLVE]);
  const order = await findInOrganization(auth, id);
  const incident = order.incidents.find((i) => i._id === incidentId && i.status === IncidentStatus.OPEN);
  if (!incident) throw Errors.notFound('Incident ouvert introuvable.');
  const updated = await OrderModel.findOneAndUpdate(
    {
      _id: order._id,
      organizationId: auth.organizationId,
      version: order.version,
      'incidents._id': incidentId,
      'incidents.status': IncidentStatus.OPEN,
    },
    {
      $set: { 'incidents.$.status': IncidentStatus.RESOLVED, 'incidents.$.resolution': dto.resolution, 'incidents.$.resolvedAt': new Date() },
      $inc: { version: 1 },
    },
    { returnDocument: 'after' },
  ).lean<Order>();
  if (!updated) throw versionConflict();
  await recordAudit({
    auth,
    organizationId: auth.organizationId,
    action: 'ORDER_INCIDENT_RESOLVED',
    target: { type: 'ORDER', id: updated._id, label: `Commande n° ${updated.dailyNumber}` },
    details: { resolution: dto.resolution },
    ip: clientIp(req),
  });
  return { order: staffOrderView(updated, auth) };
}

// ---------------------------------------------------------------- Outils internes

/** CMD-04 : une commande non confirmee dans le delai configure expire. */
async function expirePending(organizationId: string) {
  const settings = await RestaurantSettingsModel.findById(organizationId);
  const timeout = Math.max(1, settings?.pendingOrderTimeoutMinutes ?? 10);
  const limit = new Date(Date.now() - timeout * 60_000);
  const expired = await OrderModel.find({ organizationId, status: OrderStatus.PENDING, createdAt: { $lte: limit } })
    .limit(50)
    .lean<Order[]>();
  for (const item of expired) {
    await OrderModel.updateOne(
      { _id: item._id, organizationId, status: OrderStatus.PENDING, version: item.version },
      {
        $set: { status: OrderStatus.EXPIRED },
        $push: {
          events: {
            fromStatus: OrderStatus.PENDING,
            toStatus: OrderStatus.EXPIRED,
            action: 'expire',
            actorMembershipId: null,
            actorRole: 'SYSTEM',
            reason: null,
            createdAt: new Date(),
          },
        },
        $inc: { version: 1 },
      },
    );
  }
}

/** Numero du jour (1, 2, 3...) incremente de facon atomique, sans doublon meme en cas de course. */
async function nextDailyNumber(organizationId: string, businessDate: string): Promise<number> {
  const filter = { organizationId, businessDate };
  try {
    const counter = await OrderCounterModel.findOneAndUpdate(
      filter,
      { $inc: { sequence: 1 }, $setOnInsert: filter },
      { upsert: true, returnDocument: 'after' },
    ).lean<OrderCounter>();
    return counter!.sequence;
  } catch (err) {
    // Les deux premieres commandes du jour peuvent tenter de creer le compteur en meme temps.
    if ((err as { code?: number }).code !== 11000) throw err;
    const counter = await OrderCounterModel.findOneAndUpdate(filter, { $inc: { sequence: 1 } }, { returnDocument: 'after' }).lean<
      OrderCounter
    >();
    if (!counter) throw err;
    return counter.sequence;
  }
}

function businessDateOf(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

async function findRestaurant(slug: string): Promise<Organization> {
  const restaurant = await OrganizationModel.findOne({
    slug: slug.toLowerCase(),
    type: OrganizationType.RESTAURANT,
    status: OrganizationStatus.ACTIVE,
  }).lean<Organization>();
  if (!restaurant) throw Errors.notFound('Restaurant introuvable.');
  return restaurant;
}

async function findInOrganization(auth: OrganizationAuthContext, id: string, withPickupHash = false): Promise<Order> {
  // Filtre par organisation : la commande d'un autre restaurant est "introuvable".
  const query = OrderModel.findOne({ _id: id, organizationId: auth.organizationId });
  if (withPickupHash) query.select('+pickupCodeHash +pickupQrHash');
  const order = await query.lean<Order>();
  if (!order || !canAccessStaffOrder(auth, order)) throw Errors.notFound('Commande introuvable.');
  return order;
}

function canAccessStaffOrder(auth: OrganizationAuthContext, order: Order): boolean {
  if (auth.role === MembershipRole.PATRON) return true;
  if (auth.role === MembershipRole.CAISSIER) return order.channel !== OrderChannel.DELIVERY;
  if (auth.role === MembershipRole.CHEF) {
    return [OrderStatus.ACCEPTED, OrderStatus.IN_PREPARATION, OrderStatus.READY, OrderStatus.CANCELLED_AFTER_PREPARATION].includes(order.status);
  }
  if (auth.role === MembershipRole.LIVREUR) {
    return order.channel === OrderChannel.DELIVERY && order.delivery?.driverMembershipId === auth.membershipId;
  }
  return false;
}

function staffOrderView(order: Order, auth: OrganizationAuthContext) {
  const result: Record<string, any> = view(order, true);
  // Tracking tokens are public-client credentials and are never needed by staff.
  delete result.trackingToken;
  if (auth.role === MembershipRole.CHEF) {
    for (const key of ['paymentStatus', 'paidAmount', 'remainingAmount', 'subtotal', 'deliveryFee', 'total', 'currency', 'customerName', 'customerPhone', 'delivery', 'payments']) {
      delete result[key];
    }
    result.lines = result.lines.map(({ unitPrice: _unitPrice, lineTotal: _lineTotal, ...line }: Record<string, unknown>) => line);
  }
  return result;
}

function assertRestaurant(auth: OrganizationAuthContext) {
  if (auth.organizationType !== OrganizationType.RESTAURANT) {
    throw Errors.forbidden('Le module commandes est réservé aux restaurants.');
  }
}

/** Au moins une des permissions (les guards ne savent exprimer que "toutes"). */
function assertAny(auth: OrganizationAuthContext, permissions: Permission[]) {
  if (!permissions.some((p) => auth.permissions.includes(p))) throw Errors.forbidden();
}

function pickupCodeExpiry(order: Order): Date | null {
  if (order.pickupCodeExpiresAt) return new Date(order.pickupCodeExpiresAt);
  return order.readyAt ? new Date(new Date(order.readyAt).getTime() + PICKUP_CODE_TTL_MS) : null;
}

function pickupCredentials(order: Order) {
  const empty = { pickupCode: null, pickupQrToken: null, pickupCodeExpiresAt: null };
  const expiresAt = pickupCodeExpiry(order);
  if (order.channel === OrderChannel.DELIVERY || order.status !== OrderStatus.READY || order.pickupClaimedAt || !expiresAt || expiresAt.getTime() <= Date.now()) return empty;
  const pickupCode = createManualPickupCode(order._id);
  const pickupQrToken = createPickupCode(order._id);
  const legacyQrHash = order.pickupQrHash ?? (verifyPickupQrToken(order._id, pickupQrToken, order.pickupCodeHash) ? order.pickupCodeHash : null);
  return {
    pickupCode: verifyManualPickupCode(order._id, pickupCode, order.pickupCodeHash) ? pickupCode : null,
    pickupQrToken: legacyQrHash && verifyPickupQrToken(order._id, pickupQrToken, legacyQrHash) ? pickupQrToken : null,
    pickupCodeExpiresAt: expiresAt.toISOString(),
  };
}

async function recordFailedPickupAttempt(orderId: string, pickupExpiresAt: Date): Promise<number | null> {
  const bucket = createHash('sha256').update(`pickup-attempt\0${orderId}\0${pickupExpiresAt.getTime()}`).digest('hex');
  const expiresAt = new Date(pickupExpiresAt.getTime() + 24 * 60 * 60_000);
  let row: { count: number };
  try {
    row = await PublicRateLimitModel.findOneAndUpdate(
      { _id: bucket }, { $inc: { count: 1 }, $setOnInsert: { expiresAt } }, { upsert: true, returnDocument: 'after' },
    ).lean() as { count: number };
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    const existing = await PublicRateLimitModel.findOneAndUpdate({ _id: bucket }, { $inc: { count: 1 } }, { returnDocument: 'after' }).lean();
    if (!existing) throw error;
    row = existing;
  }
  if (row.count <= MAX_FAILED_PICKUP_ATTEMPTS) return null;
  return Math.max(1, Math.ceil((pickupExpiresAt.getTime() - Date.now()) / 1000));
}

function creationResult(order: Order, replayed: boolean) {
  return {
    order: view(order, true),
    trackingUrl: `/suivi/${order.trackingToken}`,
    ...pickupCredentials(order),
    replayed,
  };
}

/**
 * Vue envoyee au navigateur. privateFields = personnel du restaurant (ou client qui vient
 * de commander) : telephone, paiements, incidents, jeton de suivi. Jamais l'empreinte du QR.
 */
export function view(order: Order, privateFields = false) {
  return {
    id: order._id,
    dailyNumber: order.dailyNumber,
    businessDate: order.businessDate,
    channel: order.channel,
    status: order.status,
    statusLabel: ORDER_STATUS_LABELS[order.status],
    paymentStatus: order.paymentStatus,
    paidAmount: round(order.payments.reduce((sum,p)=>sum+p.amount,0)),
    remainingAmount: round(Math.max(0,order.total-order.payments.reduce((sum,p)=>sum+p.amount,0))),
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    currency: order.currency,
    estimatedPreparationMinutes: order.estimatedPreparationMinutes,
    estimateSource: order.estimateSource,
    customerName: order.customerName,
    ...(privateFields ? { customerPhone: order.customerPhone, delivery: order.delivery } : {}),
    tableLabel: order.tableLabel,
    lines: order.lines.map((line) => ({
      id: line._id,
      dishId: line.dishId,
      dishName: line.dishNameSnapshot,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      status: line.status,
      options: line.options,
      notes: line.notes,
    })),
    events: order.events,
    ...(privateFields ? { payments: order.payments, incidents: order.incidents, trackingToken: order.trackingToken } : {}),
    pickupClaimedAt: order.pickupClaimedAt,
    pickupCodeExpiresAt: order.pickupCodeExpiresAt,
    cancelReason: order.cancelReason,
    closureReason: order.closureReason,
    closedAt: order.closedAt,
    rejectionReasonCode: order.rejectionReasonCode,
    version: order.version,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    availableActions: availableActions(order.status, order.channel),
  };
}
