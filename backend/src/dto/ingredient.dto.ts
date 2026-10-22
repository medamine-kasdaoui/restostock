import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import { BaseUnit } from '../lib/units';
import { IsDecimalAtLeastZero } from '../lib/decimal';

export class CreateIngredientDto {
  @IsString({ message: 'Le nom est requis.' })
  @Length(2, 120, { message: 'Le nom doit contenir entre 2 et 120 caractères.' })
  @Matches(/\S.*\S|\S/, { message: 'Le nom ne peut pas être composé uniquement d’espaces.' })
  name: string;

  /** Categorie facultative ; le service verifie qu'elle appartient au meme restaurant. */
  @IsOptional()
  @IsString({ message: 'Identifiant de catégorie invalide.' })
  categoryId?: string;

  @IsEnum(BaseUnit, { message: 'Unité de base invalide (g, mL ou pièce).' })
  baseUnit: BaseUnit;

  @IsOptional()
  @IsDecimalAtLeastZero({ message: 'Le seuil d’alerte doit être un nombre positif ou nul (ex. 2.500).' })
  minStock?: string;

  @IsOptional()
  @IsInt({ message: 'Le nombre de jours avant alerte doit être un entier.' })
  @Min(0, { message: 'Le nombre de jours avant alerte ne peut pas être négatif.' })
  @Max(365, { message: 'Le nombre de jours avant alerte ne peut pas dépasser 365.' })
  expiryWarningDays?: number;

  @IsOptional()
  @IsString({ message: "L'emplacement est invalide." })
  @Length(0, 120, { message: "L'emplacement ne peut pas dépasser 120 caractères." })
  location?: string;
}

export class UpdateIngredientDto {
  @IsOptional()
  @IsString({ message: 'Le nom est invalide.' })
  @Length(2, 120, { message: 'Le nom doit contenir entre 2 et 120 caractères.' })
  name?: string;

  /** null = retirer la categorie. */
  @IsOptional()
  @Transform(({ value }) => (value === '' ? null : value))
  categoryId?: string | null;

  /**
   * L'unite de base ne peut pas changer des que le stock contient des
   * mouvements : les anciennes quantites perdraient leur sens.
   */
  @IsOptional()
  @IsEnum(BaseUnit, { message: 'Unité de base invalide (g, mL ou pièce).' })
  baseUnit?: BaseUnit;

  @IsOptional()
  @IsDecimalAtLeastZero({ message: 'Le seuil d’alerte doit être un nombre positif ou nul (ex. 2.500).' })
  minStock?: string;

  @IsOptional()
  @IsInt({ message: 'Le nombre de jours avant alerte doit être un entier.' })
  @Min(0, { message: 'Le nombre de jours avant alerte ne peut pas être négatif.' })
  @Max(365, { message: 'Le nombre de jours avant alerte ne peut pas dépasser 365.' })
  expiryWarningDays?: number;

  @IsOptional()
  @IsString({ message: "L'emplacement est invalide." })
  @Length(0, 120, { message: "L'emplacement ne peut pas dépasser 120 caractères." })
  location?: string | null;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : value === true || value === 'true'))
  @IsBoolean({ message: "L'état est invalide." })
  active?: boolean;
}
