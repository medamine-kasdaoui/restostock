import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Demande publique d'acces : aucun champ de statut, de role ou de mot de passe. */
export class CreateRegistrationDto {
  @Transform(trim)
  @IsIn(['RESTAURANT', 'SUPPLIER'], { message: 'Choisissez Restaurant ou Fournisseur.' })
  type: 'RESTAURANT' | 'SUPPLIER';

  @Transform(trim)
  @IsString() @MinLength(1, { message: "Le nom de l'organisation est obligatoire." }) @MaxLength(120, { message: 'Entre 1 et 120 caractères.' })
  organizationName: string;

  @Transform(trim)
  @IsString() @MinLength(1, { message: 'Le prénom est obligatoire.' }) @MaxLength(80, { message: 'Entre 1 et 80 caractères.' })
  firstName: string;

  @Transform(trim)
  @IsString() @MinLength(1, { message: 'Le nom est obligatoire.' }) @MaxLength(80, { message: 'Entre 1 et 80 caractères.' })
  lastName: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Adresse e-mail invalide.' }) @MaxLength(160, { message: 'Adresse e-mail trop longue.' })
  email: string;

  @Transform(trim)
  @Matches(/^\+?[0-9 ()-]{8,25}$/, { message: 'Numéro de téléphone invalide.' })
  phone: string;

  @Transform(trim)
  @IsString() @MinLength(1, { message: 'Indiquez une adresse.' }) @MaxLength(300, { message: '300 caractères maximum.' })
  address: string;

  @IsOptional()
  @Transform(trim)
  @IsString() @MaxLength(120, { message: '120 caractères maximum.' })
  activity?: string;
}

export class RejectRegistrationDto {
  @Transform(trim)
  @IsString() @MinLength(5, { message: 'Précisez un motif de 5 à 500 caractères.' }) @MaxLength(500, { message: 'Précisez un motif de 5 à 500 caractères.' })
  reason: string;
}

export class DemoPaymentDto {
  @IsIn(['success', 'failed'], { message: 'Choisissez un résultat de démonstration.' })
  outcome: 'success' | 'failed';
}
