import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { StrongPassword } from '../lib/password-policy';
import { PaymentMethod } from '../models/organization';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const PHONE_MESSAGE = 'Numéro de téléphone invalide (chiffres et espaces, 8 à 20).';
const PHONE_REGEX = /^\+?[0-9 ]{8,20}$/;

/** Compte principal du fournisseur (champ `password` cote navigateur). */
export class SupplierOwnerDto {
  @Transform(trim)
  @IsString({ message: 'Le prénom est obligatoire.' })
  @MinLength(1, { message: 'Le prénom est obligatoire.' })
  @MaxLength(80, { message: 'Le prénom ne peut pas dépasser 80 caractères.' })
  firstName: string;

  @Transform(trim)
  @IsString({ message: 'Le nom est obligatoire.' })
  @MinLength(1, { message: 'Le nom est obligatoire.' })
  @MaxLength(80, { message: 'Le nom ne peut pas dépasser 80 caractères.' })
  lastName: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @Matches(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, { message: 'Adresse e-mail invalide.' })
  @MaxLength(160, { message: 'Adresse e-mail trop longue.' })
  email: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? undefined : trim({ value })))
  @Matches(PHONE_REGEX, { message: PHONE_MESSAGE })
  phone?: string;

  @StrongPassword()
  password: string;
}

/**
 * Inscription publique d'un fournisseur (B2B-01). AUCUN champ de statut ou de role :
 * un fournisseur ne peut pas s'activer lui-meme.
 */
export class RegisterSupplierDto {
  @Transform(trim)
  @IsString({ message: "Le nom de l'entreprise est obligatoire." })
  @Length(2, 120, { message: "Le nom de l'entreprise doit contenir entre 2 et 120 caractères." })
  name: string;

  @Transform(trim)
  @IsString({ message: 'Précisez votre activité (ex. boucher, fromager).' })
  @Length(2, 120, { message: "L'activité doit contenir entre 2 et 120 caractères." })
  activity: string;

  @Transform(trim)
  @Matches(PHONE_REGEX, { message: PHONE_MESSAGE })
  phone: string;

  @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? undefined : value?.trim().toLowerCase()))
  @IsOptional()
  @Matches(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, { message: 'Adresse e-mail de contact invalide.' })
  @MaxLength(160, { message: 'Adresse e-mail de contact trop longue.' })
  contactEmail?: string;

  @Transform(trim)
  @IsString({ message: "L'adresse est obligatoire." })
  @Length(5, 255, { message: "L'adresse doit contenir entre 5 et 255 caractères." })
  address: string;

  @Transform(trim)
  @IsString({ message: 'Indiquez les zones que vous livrez.' })
  @Length(2, 255, { message: 'Zones de livraison invalides (255 caractères maximum).' })
  deliveryZones: string;

  @IsArray({ message: 'Choisissez au moins un mode de paiement.' })
  @ArrayMinSize(1, { message: 'Choisissez au moins un mode de paiement.' })
  @ArrayMaxSize(2, { message: 'Deux modes de paiement maximum.' })
  @IsEnum(PaymentMethod, { each: true, message: 'Mode de paiement invalide.' })
  paymentMethods: PaymentMethod[];

  @IsOptional()
  @ValidateNested()
  @Type(() => SupplierOwnerDto)
  owner: SupplierOwnerDto;
}
