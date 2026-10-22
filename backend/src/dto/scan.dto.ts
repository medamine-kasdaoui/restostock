import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';
import { ScanDocumentType } from '../models/ai-scan';
import { IsPositiveDecimal } from '../lib/decimal';

export class CreateScanDto {
  @IsEnum(ScanDocumentType, { message: 'Type de document invalide (facture ou bon de livraison).' })
  documentType: ScanDocumentType;

  /**
   * Chemin RELATIF renvoye par le relai Next.js (Etape 6), jamais une URL
   * absolue : cela empeche qu'on enregistre une adresse externe (SSRF) que le
   * service OCR telechargerait aveuglement.
   */
  @Matches(/^\/fichiers\/scans\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/, {
    message: 'Référence de document invalide (chemin de téléversement attendu).',
  })
  documentUrl: string;
}

/** Ligne du brouillon, relue et corrigee par l'utilisateur avant confirmation. */
export class ScanLineDto {
  @IsString({ message: "Identifiant d'ingrédient invalide." })
  ingredientId: string;

  @IsPositiveDecimal({ message: 'La quantité doit être un nombre positif (ex. 5.000).' })
  quantity: string;

  /** Unite d'achat reconnue ("kg", "L", "piece") ; convertie par le serveur. */
  @IsString({ message: 'Unité invalide.' })
  @Length(1, 20, { message: 'Unité invalide.' })
  unit: string;

  @IsOptional()
  @IsString({ message: 'Numéro de lot invalide.' })
  @Length(1, 60, { message: 'Le numéro de lot doit contenir entre 1 et 60 caractères.' })
  lotNumber?: string;

  @IsOptional()
  @IsString({ message: 'Date de péremption invalide.' })
  expiryDate?: string;

  @IsOptional()
  @IsPositiveDecimal({ message: 'Le coût unitaire doit être un nombre positif (ex. 3.200).' })
  unitCost?: string;
}

/** Confirmation explicite : le serveur ne cree lot + entree qu'ici. */
export class ConfirmScanDto {
  @IsArray({ message: 'Les lignes doivent être une liste.' })
  @ArrayMinSize(1, { message: 'Au moins une ligne est requise.' })
  @ArrayMaxSize(100, { message: 'Trop de lignes (100 max).' })
  @ValidateNested({ each: true })
  @Type(() => ScanLineDto)
  lines: ScanLineDto[];

  /** Taux de confiance corrige par l'utilisateur (optionnel, trace). */
  @IsOptional()
  @IsNumber({}, { message: 'Le taux de confiance est invalide.' })
  confidence?: number;
}

export class RejectScanDto {
  @IsOptional()
  @IsString({ message: 'Le motif est invalide.' })
  @Length(0, 255, { message: 'Le motif ne peut pas dépasser 255 caractères.' })
  reason?: string;
}

/** Brouillon revisable : lignes extraites (ou saisies a la main) avant confirmation. */
export class DraftLineDto {
  @IsString({ message: 'Chaque ligne doit avoir un libellé.' })
  @Length(1, 200, { message: 'Libellé de ligne invalide.' })
  raw: string;

  @IsOptional()
  @IsString({ message: 'Nom d’ingrédient invalide.' })
  @Length(0, 120, { message: 'Nom d’ingrédient trop long.' })
  name?: string;

  @IsOptional()
  @IsPositiveDecimal({ message: 'Quantité invalide.' })
  quantity?: string;

  @IsOptional()
  @IsString({ message: 'Unité invalide.' })
  @Length(0, 20, { message: 'Unité trop longue.' })
  unit?: string;

  @IsOptional()
  @IsPositiveDecimal({ message: 'Prix invalide.' })
  price?: string;
}

export class SaveDraftDto {
  @IsArray({ message: 'Les lignes doivent être une liste.' })
  @ArrayMinSize(0, { message: 'Liste de lignes invalide.' })
  @ArrayMaxSize(100, { message: 'Trop de lignes (100 max).' })
  @ValidateNested({ each: true })
  @Type(() => DraftLineDto)
  lines: DraftLineDto[];

  @IsOptional()
  @IsString({ message: 'Nom du fournisseur invalide.' })
  @Length(0, 120, { message: 'Nom du fournisseur trop long.' })
  supplierName?: string;

  @IsOptional()
  @IsNumber({}, { message: 'Total invalide.' })
  total?: number;
}
