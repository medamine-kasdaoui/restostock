import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, Length, Matches } from 'class-validator';

export class CreateCategoryDto {
  @IsString({ message: 'Le nom est requis.' })
  @Length(2, 80, { message: 'Le nom doit contenir entre 2 et 80 caractères.' })
  @Matches(/\S.*\S|\S/, { message: 'Le nom ne peut pas être composé uniquement d’espaces.' })
  name: string;

  @IsOptional()
  @IsString({ message: 'La description est invalide.' })
  @Length(0, 255, { message: 'La description ne peut pas dépasser 255 caractères.' })
  description?: string;
}

export class UpdateCategoryDto {
  @IsOptional()
  @IsString({ message: 'Le nom est invalide.' })
  @Length(2, 80, { message: 'Le nom doit contenir entre 2 et 80 caractères.' })
  name?: string;

  @IsOptional()
  @IsString({ message: 'La description est invalide.' })
  @Length(0, 255, { message: 'La description ne peut pas dépasser 255 caractères.' })
  description?: string;

  /** Archivage logique : la categorie reste dans l'historique. */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean({ message: "L'état est invalide." })
  active?: boolean;
}
