import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { StrongPassword } from '../lib/password-policy';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : trim({ value });
const PHONE_MESSAGE = 'Numéro de téléphone invalide (chiffres et espaces, 8 à 20).';
const PHONE_REGEX = /^\+?[0-9 ]{8,20}$/;

/**
 * Inscription d'un client dans la table USERS existante (accountType CLIENT).
 * Aucun champ de role ni d'organisation : un client n'a aucun droit equipe.
 */
export class RegisterClientDto {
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
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(160, { message: 'Adresse e-mail trop longue.' })
  email: string;

  @StrongPassword()
  password: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @Matches(PHONE_REGEX, { message: PHONE_MESSAGE })
  phone?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @MaxLength(255, { message: 'Adresse trop longue (255 caractères max).' })
  address?: string;
}

/** Mise a jour du profil client (nom, telephone, adresse). L'e-mail et le mot de passe ont un parcours dedie. */
export class UpdateProfileDto {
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

  @IsOptional()
  @Transform(emptyToUndefined)
  @Matches(PHONE_REGEX, { message: PHONE_MESSAGE })
  phone?: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @MaxLength(255, { message: 'Adresse trop longue (255 caractères max).' })
  address?: string;
}
