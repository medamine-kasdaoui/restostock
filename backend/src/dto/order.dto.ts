import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ORDER_ACTIONS } from '../lib/order-state';
import { IncidentType, OrderChannel, OrderPaymentMethod, OrderStatus, PaymentChoice } from '../lib/order.enums';

/**
 * DTOs du module Commandes, convertis du zod du depot d'equipe en class-validator
 * (convention de backend-next). Ce sont des CLASSES : seules les classes portent
 * les decorators, sinon la validation ne voit rien.
 */

/** Trime une chaine ; chaine vide ou espaces = non fournie (comme optionalText de zod). */
const trimOrUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

/** GET /api/orders — filtre de la file des commandes (pas de pagination : la file est courte). */
export class OrdersQueryDto {
  @IsOptional()
  @IsEnum(OrderStatus, { message: 'Statut invalide.' })
  status?: OrderStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La limite doit être un nombre entier.' })
  @Min(1, { message: 'La limite doit être au moins 1.' })
  @Max(100, { message: 'La limite ne peut pas dépasser 100.' })
  limit: number = 60;
}

/** POST /api/orders/:id/transitions — action du cycle de vie. */
export class OrderTransitionDto {
  @IsIn(ORDER_ACTIONS as unknown as string[], { message: 'Action inconnue.' })
  action: (typeof ORDER_ACTIONS)[number];

  @Transform(trimOrUndefined)
  @IsOptional()
  @IsString({ message: 'Le motif est invalide.' })
  @MaxLength(500, { message: 'Motif trop long (500 caractères maximum).' })
  reason?: string;

  @IsOptional()
  @IsIn(['STOCK_OUT', 'CLOSED', 'OTHER'], { message: 'Choisissez un motif de refus valide.' })
  reasonCode?: 'STOCK_OUT' | 'CLOSED' | 'OTHER';

  @Transform(trimOrUndefined)
  @IsOptional()
  @IsString({ message: 'Le motif est invalide.' })
  @MaxLength(500, { message: 'Motif trop long (500 caractères maximum).' })
  reasonText?: string;

  @IsOptional()
  @IsString({ message: 'Code de retrait invalide.' })
  @MaxLength(200, { message: 'Code de retrait invalide.' })
  pickupCode?: string;
}

/** POST /api/orders/:id/assignment — affectation d'une livraison à un livreur actif. */
export class AssignDeliveryDto {
  @IsUUID(4, { message: 'Choisissez un livreur valide.' })
  membershipId: string;
}

/** POST /api/orders/:id/close-stale — clôture d'une commande ancienne avec motif. */
export class CloseStaleOrderDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value))
  @IsString({ message: 'Le motif de clôture est obligatoire.' })
  @Length(10, 500, { message: 'Le motif doit contenir de 10 à 500 caractères.' })
  reason: string;
}

/** POST /api/orders/:id/payments — encaissement en espèces. */
export class RecordPaymentDto {
  @IsOptional()
  @IsUUID(4)
  idempotencyKey?: string;

  @IsOptional()
  @Type(() => Number)
  @Min(0.001, { message: 'Saisissez un montant en espèces valide.' })
  @Max(100000, { message: 'Montant trop élevé.' })
  cashReceived?: number;

  @IsOptional()
  @IsEnum(OrderPaymentMethod, { message: 'Seul le paiement en espèces est disponible en P1.' })
  method?: OrderPaymentMethod;

  /** Correction : annule un paiement existant par une ecriture inverse (RG-05). */
  @IsOptional()
  @IsUUID(4, { message: 'Paiement à corriger invalide.' })
  reversesPaymentId?: string;

  @Transform(trimOrUndefined)
  @IsOptional()
  @IsString({ message: 'Le motif est invalide.' })
  @MaxLength(500, { message: 'Motif trop long (500 caractères maximum).' })
  reason?: string;
}

/** POST /api/orders/:id/incidents — signale un incident sur une ligne. */
export class CreateIncidentDto {
  @IsEnum(IncidentType, { message: "Type d'incident invalide." })
  type: IncidentType;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: "Décrivez l'incident." })
  @Length(1, 500, { message: "Décrivez l'incident (500 caractères maximum)." })
  description: string;
}

/** POST /api/orders/:id/incidents/:incidentId/resolve — cloture un incident. */
export class ResolveIncidentDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Le motif de résolution est obligatoire.' })
  @Length(1, 500, { message: 'Le motif de résolution est obligatoire (500 caractères maximum).' })
  resolution: string;
}

/** Ligne de panier d'une commande publique (les prix sont recalcules serveur, CMD-01). */
export class OrderItemDto {
  @IsString({ message: 'Plat invalide.' })
  @MaxLength(60, { message: 'Plat invalide.' })
  dishId: string;

  @Type(() => Number)
  @IsInt({ message: 'Quantité invalide.' })
  @Min(1, { message: 'Quantité invalide.' })
  @Max(50, { message: 'Quantité maximale : 50.' })
  quantity: number;

  @IsOptional()
  @ArrayMaxSize(10, { message: 'Trop de suppléments.' })
  @IsString({ each: true, message: 'Supplément invalide.' })
  @MaxLength(60, { each: true, message: 'Supplément invalide.' })
  extraIds?: string[];

  @IsOptional()
  @ArrayMaxSize(10, { message: 'Trop de retraits.' })
  @IsString({ each: true, message: 'Retrait invalide.' })
  @MaxLength(60, { each: true, message: 'Retrait invalide.' })
  removals?: string[];

  @Transform(trimOrUndefined)
  @IsOptional()
  @IsString({ message: 'La note est invalide.' })
  @MaxLength(300, { message: 'Note trop longue (300 caractères maximum).' })
  notes?: string;
}

/** Adresse de livraison (canal DELIVERY uniquement). */
export class DeliveryDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: "L'adresse de livraison est obligatoire." })
  @Length(5, 300, { message: "L'adresse de livraison est obligatoire (300 caractères maximum)." })
  address: string;

  @Transform(trimOrUndefined)
  @IsOptional()
  @IsString({ message: 'La zone est invalide.' })
  @MaxLength(80, { message: 'Zone trop longue (80 caractères maximum).' })
  zone?: string;
}

/**
 * POST /api/public/menus/:slug/orders — commande d'un client SANS compte
 * (menu QR / en ligne, ACC-03). Les prix ne sont PAS envoyes par le client :
 * le serveur les recalcule (CMD-01).
 */
export class CreatePublicOrderDto {
  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{8,64}$/, { message: 'Clé de commande invalide.' })
  idempotencyKey?: string;

  @IsEnum(OrderChannel, { message: 'Canal de commande invalide.' })
  channel: OrderChannel;

  @ArrayMinSize(1, { message: 'Le panier est vide.' })
  @ArrayMaxSize(30, { message: 'Le panier contient trop de lignes (30 maximum).' })
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @Transform(trimOrUndefined)
  @IsOptional()
  @IsString({ message: 'Le nom est invalide.' })
  @MaxLength(120, { message: 'Nom trop long.' })
  customerName?: string;

  @Transform(trimOrUndefined)
  @IsOptional()
  @Matches(/^[+0-9\s().-]{8,30}$/, { message: 'Téléphone invalide.' })
  customerPhone?: string;

  @Transform(trimOrUndefined)
  @IsOptional()
  @IsString({ message: 'Le numéro de table est invalide.' })
  @MaxLength(40, { message: 'Numéro de table trop long.' })
  tableLabel?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'Heure souhaitée invalide.' })
  desiredTime?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => DeliveryDto)
  delivery?: DeliveryDto;

  /** Instructions speciales sur la commande entiere (facultatif). */
  @Transform(trimOrUndefined)
  @IsOptional()
  @IsString({ message: 'Note invalide.' })
  @MaxLength(500, { message: 'Note trop longue (500 caractères max).' })
  customerNote?: string;

  /**
   * Choix de paiement du client : paiement en ligne (passerelle) ou reglement
   * en especes a la livraison/comptoir. Defaut : especes.
   */
  @IsOptional()
  @IsEnum(PaymentChoice, { message: 'Méthode de paiement invalide.' })
  paymentChoice?: PaymentChoice;
}
