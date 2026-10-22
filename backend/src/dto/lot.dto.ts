import { IsDateString, IsOptional, IsString, Length } from 'class-validator';
import { IsDecimalAtLeastZero, IsPositiveDecimal } from '../lib/decimal';

/** Reception fournisseur : cree un lot et son mouvement d'entree atomiquement. */
export class CreateLotDto {
  @IsString({ message: "Identifiant d'ingrédient invalide." })
  ingredientId: string;

  @IsPositiveDecimal({ message: 'La quantité reçue doit être un nombre positif (ex. 5.000).' })
  receivedQty: string;

  @IsOptional()
  @IsString({ message: 'Numéro de lot invalide.' })
  @Length(1, 60, { message: 'Le numéro de lot doit contenir entre 1 et 60 caractères.' })
  lotNumber?: string;

  @IsOptional()
  @IsDecimalAtLeastZero({ message: 'Le coût unitaire doit être un nombre positif ou nul (ex. 3.200).' })
  unitCost?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Date de réception invalide (format ISO).' })
  receivedAt?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Date de péremption invalide (format ISO).' })
  expiryDate?: string;

  @IsOptional()
  @IsString({ message: 'Clé d’idempotence invalide.' })
  @Length(8, 64, { message: 'La clé d’idempotence doit contenir entre 8 et 64 caractères.' })
  idempotencyKey?: string;
}

/** Mise a jour d'un lot : uniquement les metadonnees (peremption, cout). */
export class UpdateLotDto {
  @IsOptional()
  @IsDateString({}, { message: 'Date de péremption invalide (format ISO).' })
  expiryDate?: string;

  @IsOptional()
  @IsDecimalAtLeastZero({ message: 'Le coût unitaire doit être un nombre positif ou nul (ex. 3.200).' })
  unitCost?: string;
}
