import { randomUUID } from 'node:crypto';
import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * Reservation de table (module Reservation, espace client).
 * Statuts : PENDING (demande) -> CONFIRMED / REJECTED ; CONFIRMED -> COMPLETED
 * (service effectue) ou CANCELLED (annulation client / restaurant).
 * `date` est une chaine AAAA-MM-JJ et `time` une chaine HH:mm dans le fuseau du
 * restaurant : aucune conversion de fuseau entre le client et le serveur.
 */
export const ReservationStatus = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
  COMPLETED: 'COMPLETED',
} as const;
export type ReservationStatus = (typeof ReservationStatus)[keyof typeof ReservationStatus];

/** Statuts qui occupent des couverts (une reservation annulee ou refusee libere la place). */
export const SEAT_HOLDING_STATUSES: readonly ReservationStatus[] = [ReservationStatus.PENDING, ReservationStatus.CONFIRMED];

export const ReservationSchema = new Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    organizationId: { type: String, required: true, maxlength: 36, index: true },
    /** Compte client (table users, accountType CLIENT) auteur de la demande. */
    customerId: { type: String, required: true, maxlength: 36, index: true },
    /** Reference lisible envoyee au client (RES-XXXX). */
    reference: { type: String, required: true, maxlength: 20 },
    // Identite affichee au restaurant (prefillie depuis le compte client).
    name: { type: String, required: true, maxlength: 120 },
    phone: { type: String, required: true, maxlength: 30 },
    // AAAA-MM-JJ (fuseau du restaurant) et HH:mm.
    date: { type: String, required: true, maxlength: 10, index: true },
    time: { type: String, required: true, maxlength: 5 },
    guests: { type: Number, required: true, min: 1, max: 50 },
    /** Demandes speciales du client (facultatif). */
    note: { type: String, default: null, maxlength: 500 },
    status: { type: String, enum: Object.values(ReservationStatus), default: ReservationStatus.PENDING, required: true, index: true },
    /** Tables attribuees par le serveur au moment de la confirmation de capacite. */
    tableIds: { type: [String], default: [] },
    /** Motif d'un refus ou d'une annulation (restaurant ou client). */
    statusReason: { type: String, default: null, maxlength: 300 },
    confirmedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'reservations' },
);

// Une reference unique par restaurant (la reference est le seul identifiant expose).
ReservationSchema.index({ organizationId: 1, reference: 1 }, { unique: true, name: 'uq_reservation_reference' });
// « mes reservations » : liste du client triee par date.
ReservationSchema.index({ customerId: 1, date: -1, time: -1 }, { name: 'idx_reservation_customer' });
// Verification de capacite par service : lecture des reserves d'une date.
ReservationSchema.index({ organizationId: 1, date: 1, time: 1, status: 1 }, { name: 'idx_reservation_slot' });

export type Reservation = InferSchemaType<typeof ReservationSchema>;
export const ReservationModel: Model<Reservation> =
  (models.Reservation as Model<Reservation>) || model<Reservation>('Reservation', ReservationSchema);
