import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { StrongPassword } from '../lib/password-policy';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Champs d'identite communs a toute creation de compte (employe ou proprietaire). */
export class AccountIdentityDto {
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

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? undefined : trim({ value })))
  @Matches(/^\+?[0-9 ]{8,20}$/, { message: 'Numéro de téléphone invalide (chiffres et espaces, 8 à 20).' })
  phone?: string;

  /** Mot de passe provisoire : la personne devra le changer a sa premiere connexion. */
  @StrongPassword()
  temporaryPassword: string;
}
