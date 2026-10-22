import { IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { MovementDirection, MovementType } from '../models/stock-movement';
import { IsPositiveDecimal } from '../lib/decimal';

/**
 * Mouvement de stock manuel. Le lot est choisi par le serveur (FEFO) quand
 * `lotId` est omis sur une sortie ; une entree cree toujours son lot.
 */
export class CreateMovementDto {
  @IsString({ message: "Identifiant d'ingrédient invalide." })
  ingredientId: string;

  @IsEnum(MovementType, { message: 'Type de mouvement invalide.' })
  type: MovementType;

  @IsPositiveDecimal({ message: 'La quantité doit être un nombre positif (ex. 2.500).' })
  quantity: string;

  /** Obligatoire pour LOSS et CORRECTION (verifie en service). */
  @IsOptional()
  @IsString({ message: 'Le motif est invalide.' })
  @Length(2, 255, { message: 'Le motif doit contenir entre 2 et 255 caractères.' })
  reason?: string;

  /** Sens d'une correction ; interdit pour les autres types (verifie en service). */
  @IsOptional()
  @IsEnum(MovementDirection, { message: 'Sens de correction invalide.' })
  direction?: MovementDirection;

  /** Sortie sur un lot precis ; sinon le serveur applique FEFO. */
  @IsOptional()
  @IsString({ message: 'Identifiant de lot invalide.' })
  lotId?: string;

  /** Entree : numero de lot fournisseur (auto-genere si absent). */
  @IsOptional()
  @IsString({ message: 'Numéro de lot invalide.' })
  @Length(1, 60, { message: 'Le numéro de lot doit contenir entre 1 et 60 caractères.' })
  lotNumber?: string;

  /** Entree : date de peremption saisie sur le bon de livraison. */
  @IsOptional()
  @IsString({ message: 'Date de péremption invalide.' })
  expiryDate?: string;

  /** Entree : cout unitaire decimal (chaine, RG-03). */
  @IsOptional()
  @IsPositiveDecimal({ message: 'Le coût unitaire doit être un nombre positif (ex. 3.200).' })
  unitCost?: string;

  /** Cle d'idempotence : un rejeu de la meme requete ne cree pas de doublon. */
  @IsOptional()
  @IsString({ message: 'Clé d’idempotence invalide.' })
  @Length(8, 64, { message: 'La clé d’idempotence doit contenir entre 8 et 64 caractères.' })
  idempotencyKey?: string;
}
