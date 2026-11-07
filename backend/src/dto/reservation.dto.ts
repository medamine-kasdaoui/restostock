import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : trim({ value });
const PHONE_MESSAGE = 'Numéro de téléphone invalide (chiffres et espaces, 8 à 20).';
const PHONE_REGEX = /^\+?[0-9 ]{8,20}$/;

/** Demande de reservation. La capacite restante n'est jamais recue par le client : elle est recalculee serveur. */
export class CreateReservationDto {
  @Transform(trim)
  @IsString({ message: 'Le nom est obligatoire.' })
  @MinLength(1, { message: 'Le nom est obligatoire.' })
  @MaxLength(120, { message: 'Le nom ne peut pas dépasser 120 caractères.' })
  name: string;

  @Transform(trim)
  @Matches(PHONE_REGEX, { message: PHONE_MESSAGE })
  phone: string;

  /** Date AAAA-MM-JJ (fuseau du restaurant). Le passe est refuse cote serveur. */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Date invalide (format AAAA-MM-JJ).' })
  date: string;

  /** Heure HH:mm, sur un creneau propose par l'API de disponibilite. */
  @Matches(/^\d{2}:\d{2}$/, { message: 'Heure invalide (format HH:mm).' })
  time: string;

  @Transform(({ value }) => Number(value))
  @IsInt({ message: 'Nombre de couverts invalide.' })
  @Min(1, { message: 'Au moins 1 couvert.' })
  @Max(50, { message: '50 couverts maximum.' })
  guests: number;

  @IsOptional()
  @Transform(emptyToUndefined)
  @MaxLength(500, { message: 'Demande trop longue (500 caractères max).' })
  note?: string;
}

/** Consultation des creneaux d'une date : AAAA-MM-JJ. */
export class AvailabilityQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Date invalide (format AAAA-MM-JJ).' })
  date: string;
}

/** Annulation d'une reservation par son client. */
export class CancelReservationDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @MaxLength(300, { message: 'Motif trop long (300 caractères max).' })
  reason?: string;
}

/** Statuts de reservation exposes a l'interface (libelles en francais cote frontend). */
export const RESERVATION_STATUS_VALUES = ['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED'] as const;
export type ReservationStatusValue = (typeof RESERVATION_STATUS_VALUES)[number];

/** Filtre « mes reservations » : venir / passe / toutes. */
export class ReservationsQueryDto {
  @IsOptional()
  @IsIn(['upcoming', 'past', 'all'], { message: 'Filtre invalide.' })
  scope?: 'upcoming' | 'past' | 'all';
}
