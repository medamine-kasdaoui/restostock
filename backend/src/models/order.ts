import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import {
  DeliveryStatus,
  IncidentStatus,
  IncidentType,
  LineStatus,
  OptionType,
  OrderChannel,
  OrderPaymentMethod,
  OrderStatus,
  PaymentChoice,
  PaymentStatus,
} from '../lib/order.enums';

/**
 * Commande et compteur journalier (module Commandes, port du backend d'equipe).
 * Les prix, noms de plats et options sont COPIES dans la commande : une
 * modification ulterieure du menu ne change pas les ventes passees (RG-06).
 */

export interface OrderLine {
  _id: string;
  dishId: string;
  dishNameSnapshot: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  status: LineStatus;
  options: { label: string; type: OptionType; priceDelta: number }[];
  notes: string | null;
}
export interface OrderEvent {
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  action: string;
  actorMembershipId: string | null;
  actorRole: string;
  reason: string | null;
  createdAt: Date;
}
export interface OrderPayment {
  _id: string;
  amount: number;
  cashReceived: number | null;
  changeReturned: number;
  method: OrderPaymentMethod;
  reversesPaymentId: string | null;
  reason: string | null;
  recordedByMembershipId: string | null;
  createdAt: Date;
}
export interface OrderIncident {
  _id: string;
  type: IncidentType;
  description: string;
  status: IncidentStatus;
  resolution: string | null;
  createdByMembershipId: string | null;
  createdAt: Date;
  resolvedAt: Date | null;
}
export interface OrderDelivery {
  address: string | null;
  zone: string | null;
  contactPhone: string | null;
  status: DeliveryStatus;
  driverMembershipId: string | null;
}

const LineSchema = new Schema<OrderLine>(
  {
    _id: { type: String, default: () => randomUUID() },
    dishId: { type: String, required: true },
    dishNameSnapshot: { type: String, required: true },
    unitPrice: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, max: 50 },
    lineTotal: { type: Number, required: true, min: 0 },
    status: { type: String, enum: Object.values(LineStatus), default: LineStatus.TODO },
    options: {
      type: [
        new Schema(
          {
            label: { type: String, required: true },
            type: { type: String, enum: Object.values(OptionType), required: true },
            priceDelta: { type: Number, required: true, default: 0 },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    notes: { type: String, maxlength: 300, default: null },
  },
  { _id: false },
);

const EventSchema = new Schema<OrderEvent>(
  {
    fromStatus: { type: String, enum: [...Object.values(OrderStatus), null], default: null },
    toStatus: { type: String, enum: Object.values(OrderStatus), required: true },
    action: { type: String, required: true },
    actorMembershipId: { type: String, default: null },
    actorRole: { type: String, default: 'CUSTOMER' },
    reason: { type: String, maxlength: 500, default: null },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const PaymentSchema = new Schema<OrderPayment>(
  {
    _id: { type: String, default: () => randomUUID() },
    amount: { type: Number, required: true },
    cashReceived: { type: Number, default: null },
    changeReturned: { type: Number, default: 0 },
    method: { type: String, enum: Object.values(OrderPaymentMethod), default: OrderPaymentMethod.CASH },
    reversesPaymentId: { type: String, default: null },
    reason: { type: String, maxlength: 500, default: null },
    recordedByMembershipId: { type: String, default: null },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const IncidentSchema = new Schema<OrderIncident>(
  {
    _id: { type: String, default: () => randomUUID() },
    type: { type: String, enum: Object.values(IncidentType), required: true },
    description: { type: String, required: true, maxlength: 500 },
    status: { type: String, enum: Object.values(IncidentStatus), default: IncidentStatus.OPEN },
    resolution: { type: String, maxlength: 500, default: null },
    createdByMembershipId: { type: String, default: null },
    createdAt: { type: Date, default: () => new Date() },
    resolvedAt: { type: Date, default: null },
  },
  { _id: false },
);

const DeliverySchema = new Schema<OrderDelivery>(
  {
    address: { type: String, maxlength: 300, default: null },
    zone: { type: String, maxlength: 80, default: null },
    contactPhone: { type: String, maxlength: 30, default: null },
    status: { type: String, enum: Object.values(DeliveryStatus), default: DeliveryStatus.WAITING },
    driverMembershipId: { type: String, default: null },
  },
  { _id: false },
);

export const OrderSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    channel: { type: String, enum: Object.values(OrderChannel), required: true },
    status: { type: String, enum: Object.values(OrderStatus), default: OrderStatus.PENDING },
    paymentStatus: { type: String, enum: Object.values(PaymentStatus), default: PaymentStatus.DUE },
    // Jour de service (AAAA-MM-JJ, fuseau du restaurant) : le numero repart a 1 chaque jour.
    businessDate: { type: String, required: true },
    dailyNumber: { type: Number, required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, default: 0, min: 0 },
    total: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'TND' },
    customerName: { type: String, maxlength: 120, default: null },
    customerPhone: { type: String, maxlength: 30, default: null },
    // Compte client (table users, accountType CLIENT) auteur de la commande.
    // Null = commande anonyme du menu public. Indexe : « mes commandes ».
    customerId: { type: String, maxlength: 36, default: null, index: true },
    // Instructions speciales du client sur la commande entiere.
    customerNote: { type: String, maxlength: 500, default: null },
    // Choix de paiement exprime a la commande (voir PaymentChoice).
    paymentChoice: { type: String, enum: Object.values(PaymentChoice), default: PaymentChoice.CASH_ON_DELIVERY },
    tableLabel: { type: String, maxlength: 40, default: null },
    desiredTime: { type: Date, default: null },
    lines: { type: [LineSchema], required: true },
    events: { type: [EventSchema], default: [] },
    payments: { type: [PaymentSchema], default: [] },
    incidents: { type: [IncidentSchema], default: [] },
    delivery: { type: DeliverySchema, default: null },
    acceptedAt: { type: Date, default: null },
    readyAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelReason: { type: String, maxlength: 500, default: null },
    // Cle envoyee par le navigateur : un double clic ne cree pas deux commandes (CMD-03).
    idempotencyKey: { type: String, maxlength: 64, default: undefined },
    // Jeton aleatoire du lien de suivi prive (ACC-03).
    trackingToken: { type: String, required: true },
    // Jamais renvoye par defaut, comme l'empreinte d'un mot de passe.
    pickupCodeHash: { type: String, default: null, select: false },
    pickupQrHash: { type: String, default: null, select: false },
    pickupCodeExpiresAt: { type: Date, default: null },
    pickupClaimedAt: { type: Date, default: null },
    pickupClaimedByMembershipId: { type: String, default: null },
    closedAt: { type: Date, default: null },
    closureReason: { type: String, maxlength: 500, default: null },
    rejectionReasonCode: { type: String, enum: ['STOCK_OUT', 'CLOSED', 'OTHER'], default: null },
    rejectionReasonText: { type: String, maxlength: 500, default: null },
    estimatedPreparationMinutes: { type: Number, required: true },
    estimateSource: { type: String, enum: ['STANDARD', 'AI'], default: 'STANDARD' },
    // Numero de version : deux modifications simultanees ne s'ecrasent pas (la 2e est refusee).
    version: { type: Number, default: 1 },
  },
  { timestamps: true, versionKey: false, collection: 'orders', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
OrderSchema.index({ organizationId: 1, businessDate: 1, dailyNumber: 1 }, { unique: true, name: 'uq_orders_daily_number' });
OrderSchema.index(
  { organizationId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } }, name: 'uq_orders_idempotency' },
);
OrderSchema.index({ trackingToken: 1 }, { unique: true, name: 'uq_orders_tracking_token' });
OrderSchema.index({ organizationId: 1, status: 1, createdAt: -1 }, { name: 'idx_orders_org_status' });
OrderSchema.index({ organizationId: 1, businessDate: 1, status: 1 }, { name: 'idx_orders_business_day_status' });
OrderSchema.index({ organizationId: 1, channel: 1, 'delivery.driverMembershipId': 1, status: 1 }, { name: 'idx_orders_delivery_driver' });

export type Order = InferSchemaType<typeof OrderSchema>;

export const OrderCounterSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36 },
    businessDate: { type: String, required: true },
    sequence: { type: Number, default: 0 },
  },
  { versionKey: false, collection: 'order_counters', toJSON: { virtuals: true }, toObject: { virtuals: true } },
);
OrderCounterSchema.index({ organizationId: 1, businessDate: 1 }, { unique: true, name: 'uq_order_counters_day' });

export type OrderCounter = InferSchemaType<typeof OrderCounterSchema>;

export const OrderModel: Model<Order> = (models.Order as Model<Order>) || model<Order>('Order', OrderSchema);
export const OrderCounterModel: Model<OrderCounter> =
  (models.OrderCounter as Model<OrderCounter>) || model<OrderCounter>('OrderCounter', OrderCounterSchema);
