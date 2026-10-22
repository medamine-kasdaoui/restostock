import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { MembershipRole } from '../lib/permissions';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Tous les champs sont facultatifs : seuls ceux envoyes sont modifies. L'e-mail n'est pas modifiable. */
export class UpdateEmployeeDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Prénom invalide.' })
  @MinLength(1, { message: 'Le prénom est obligatoire.' })
  @MaxLength(80, { message: 'Le prénom ne peut pas dépasser 80 caractères.' })
  firstName?: string;

  @IsOptional()
  @Transform(trim)
  @IsString({ message: 'Nom invalide.' })
  @MinLength(1, { message: 'Le nom est obligatoire.' })
  @MaxLength(80, { message: 'Le nom ne peut pas dépasser 80 caractères.' })
  lastName?: string;

  /** null ou "" efface le numero. */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : trim({ value })))
  @ValidateIf((_o, v) => v !== null)
  @Matches(/^\+?[0-9 ]{8,20}$/, { message: 'Numéro de téléphone invalide (chiffres et espaces, 8 à 20).' })
  phone?: string | null;

  @IsOptional()
  @IsEnum(MembershipRole, { message: 'Rôle invalide.' })
  role?: MembershipRole;

  @IsOptional()
  @IsArray({ message: 'Les délégations doivent être une liste.' })
  @ArrayMaxSize(10, { message: 'Trop de délégations.' })
  @IsString({ each: true, message: 'Délégation invalide.' })
  delegations?: string[];
}
