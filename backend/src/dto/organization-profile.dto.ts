import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';

const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? (value.trim() === '' ? null : value.trim()) : value;

/** Coordonnees d'une organisation. Les champs facultatifs acceptent "" ou null pour effacer. */
export class OrganizationProfileDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Le nom est obligatoire.' })
  @MinLength(2, { message: 'Le nom doit contenir au moins 2 caractères.' })
  @MaxLength(120, { message: 'Le nom ne peut pas dépasser 120 caractères.' })
  name: string;

  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(120, { message: "L'activité ne peut pas dépasser 120 caractères." })
  activity?: string | null;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? (value.trim() === '' ? null : value.trim().toLowerCase()) : value))
  @ValidateIf((_o, v) => v !== null)
  @IsEmail({}, { message: 'Adresse e-mail de contact invalide.' })
  @MaxLength(160)
  contactEmail?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @Matches(/^\+?[0-9 ]{8,20}$/, { message: 'Numéro de téléphone invalide (chiffres et espaces, 8 à 20).' })
  phone?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(255, { message: "L'adresse ne peut pas dépasser 255 caractères." })
  address?: string | null;
}
