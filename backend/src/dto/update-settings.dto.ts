import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { OrganizationProfileDto } from './organization-profile.dto';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// Listes officielles fournies par Node (Intl) : pas de liste a maintenir a la main.
export const TIMEZONES = Intl.supportedValuesOf('timeZone');
export const CURRENCIES = Intl.supportedValuesOf('currency');

export class OpeningHoursDayDto {
  @IsInt({ message: 'Jour invalide.' })
  @Min(0, { message: 'Jour invalide.' })
  @Max(6, { message: 'Jour invalide.' })
  day: number;

  @IsBoolean({ message: 'Indiquez si le restaurant est fermé ce jour-là.' })
  closed: boolean;

  @Matches(TIME, { message: "Heure d'ouverture invalide (format HH:MM)." })
  open: string;

  @Matches(TIME, { message: 'Heure de fermeture invalide (format HH:MM).' })
  close: string;
}

export class ServiceModesDto {
  @IsBoolean() onSite: boolean;
  @IsBoolean() takeaway: boolean;
  @IsBoolean() delivery: boolean;
}

/** Remplacement complet des parametres (PUT) : le formulaire envoie toujours tout. */
export class UpdateSettingsDto extends OrganizationProfileDto {
  @IsIn(TIMEZONES, { message: 'Fuseau horaire inconnu.' })
  timezone: string;

  @IsIn(CURRENCIES, { message: 'Devise inconnue (code ISO à 3 lettres, ex. TND).' })
  currency: string;

  @IsInt({ message: 'Le nombre de décimales doit être un entier.' })
  @Min(0, { message: 'Le nombre de décimales doit être entre 0 et 3.' })
  @Max(3, { message: 'Le nombre de décimales doit être entre 0 et 3.' })
  currencyDecimals: number;

  @IsArray({ message: 'Horaires invalides.' })
  @ArrayMinSize(7, { message: 'Les 7 jours de la semaine sont requis.' })
  @ArrayMaxSize(7, { message: 'Les 7 jours de la semaine sont requis.' })
  @ValidateNested({ each: true })
  @Type(() => OpeningHoursDayDto)
  openingHours: OpeningHoursDayDto[];

  @ValidateNested()
  @Type(() => ServiceModesDto)
  serviceModes: ServiceModesDto;

  /** Chaine decimale (ex. "4.500") : jamais de nombre flottant pour un montant (RG-03). */
  @Matches(/^\d{1,7}(\.\d{1,3})?$/, { message: 'Frais de livraison invalides (ex. 4.500).' })
  deliveryFee: string;

  @IsInt({ message: 'Le délai doit être un nombre entier de minutes.' })
  @Min(1, { message: "Le délai doit être d'au moins 1 minute." })
  @Max(240, { message: 'Le délai ne peut pas dépasser 240 minutes.' })
  pendingOrderTimeoutMinutes: number;
}
