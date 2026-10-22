import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsOptional, IsString, Length, ValidateNested } from 'class-validator';
import { IsDecimalAtLeastZero } from '../lib/decimal';

export class CreateInventoryDto {
  @IsOptional()
  @IsString({ message: 'Le libellé est invalide.' })
  @Length(0, 160, { message: 'Le libellé ne peut pas dépasser 160 caractères.' })
  label?: string;
}

/** Comptage d'une ligne : la quantite physique constatee. */
export class CountLineDto {
  @IsString({ message: "Identifiant d'ingrédient invalide." })
  ingredientId: string;

  @IsDecimalAtLeastZero({ message: 'La quantité comptée doit être un nombre positif ou nul (ex. 3.500).' })
  countedQty: string;

  /** Obligatoire si un ecart est constate (verifie a la validation). */
  @IsOptional()
  @IsString({ message: 'Le motif est invalide.' })
  @Length(0, 255, { message: 'Le motif ne peut pas dépasser 255 caractères.' })
  reason?: string;
}

export class SaveLinesDto {
  @IsArray({ message: 'Les lignes doivent être une liste.' })
  @ArrayMinSize(1, { message: 'Au moins une ligne est requise.' })
  @ArrayMaxSize(200, { message: 'Trop de lignes d’un coup (200 max).' })
  @ValidateNested({ each: true })
  @Type(() => CountLineDto)
  lines: CountLineDto[];
}
