import { IsEnum, IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { PaginationQuery } from '../lib/pagination';
import { AlertStatus, AlertType } from '../models/stock-alert';
import { LotStatus } from '../models/stock-lot';
import { MovementType } from '../models/stock-movement';
import { ScanStatus } from '../models/ai-scan';

/**
 * Filtres pagines des listes du module 2.
 *
 * IMPORTANT : ce sont des CLASSES, pas des interfaces. Une interface est
 * effacee par TypeScript a la compilation : la validation verrait alors
 * `Object` comme metatype, n'appliquerait ni `@Type(() => Number)` ni les
 * valeurs par defaut, et `page`/`pageSize` resteraient des chaines brutes.
 * MongoDB refuse alors `$skip: NaN` (aggregate) ou `$limit: "8"` (chaine) et
 * l'endpoint repond 500 — c'est precisement le bug qui faisait tomber le
 * tableau de bord /stock. Toute nouvelle liste doit declarer sa query ici.
 */

/** GET /stock/lots : filtres de la liste des lots. */
export class LotsQueryDto extends PaginationQuery {
  @IsOptional()
  @IsString({ message: "Identifiant d'ingrédient invalide." })
  @Length(1, 36, { message: "Identifiant d'ingrédient invalide." })
  ingredientId?: string;

  @IsOptional()
  @IsEnum(LotStatus, { message: 'Statut de lot invalide.' })
  status?: LotStatus;

  /** 'true' = perime dans expiryWarningDays jours ou deja perime. */
  @IsOptional()
  @IsIn(['true', 'false'], { message: 'Filtre de péremption invalide.' })
  expiringSoon?: string;
}

/** GET /stock/ingredients : filtres de la liste des ingrédients. */
export class IngredientsQueryDto extends PaginationQuery {
  @IsOptional()
  @IsString({ message: 'La recherche est invalide.' })
  @MaxLength(120, { message: 'La recherche est trop longue.' })
  search?: string;

  @IsOptional()
  @IsString({ message: 'Identifiant de catégorie invalide.' })
  @Length(1, 36, { message: 'Identifiant de catégorie invalide.' })
  categoryId?: string;

  /** 'true' = actifs, 'false' = archives, absent = tous. */
  @IsOptional()
  @IsIn(['true', 'false'], { message: "Filtre d'état invalide." })
  active?: string;

  /** 'true' = uniquement sous le seuil d'alerte. */
  @IsOptional()
  @IsIn(['true', 'false'], { message: 'Filtre de stock invalide.' })
  lowStock?: string;
}

/** GET /stock/movements : filtres de l'historique des mouvements. */
export class MovementsQueryDto extends PaginationQuery {
  @IsOptional()
  @IsString({ message: "Identifiant d'ingrédient invalide." })
  @Length(1, 36, { message: "Identifiant d'ingrédient invalide." })
  ingredientId?: string;

  @IsOptional()
  @IsEnum(MovementType, { message: 'Type de mouvement invalide.' })
  type?: MovementType;
}

/** GET /stock/alerts : filtres des alertes de stock et de peremption. */
export class AlertsQueryDto extends PaginationQuery {
  @IsOptional()
  @IsEnum(AlertStatus, { message: "Statut d'alerte invalide." })
  status?: AlertStatus;

  @IsOptional()
  @IsEnum(AlertType, { message: "Type d'alerte invalide." })
  type?: AlertType;
}

/** GET /stock/scans : filtres des factures scannees. */
export class ScansQueryDto extends PaginationQuery {
  @IsOptional()
  @IsEnum(ScanStatus, { message: 'Statut de scan invalide.' })
  status?: ScanStatus;
}

/** GET /stock/categories : recherche par nom. */
export class CategoriesQueryDto extends PaginationQuery {
  @IsOptional()
  @IsString({ message: 'La recherche est invalide.' })
  @MaxLength(80, { message: 'La recherche est trop longue.' })
  search?: string;
}
