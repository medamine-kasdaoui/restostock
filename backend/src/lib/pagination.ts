import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * Pagination commune a toutes les listes. CLASSE (pas interface ni type) :
 * seule une classe porte les decorators, sinon le ValidationPipe ne voit rien.
 */
export class PaginationQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La page doit être un nombre entier.' })
  @Min(1, { message: 'La page doit être au moins 1.' })
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'La taille de page doit être un nombre entier.' })
  @Min(1, { message: 'La taille de page doit être au moins 1.' })
  @Max(50, { message: 'La taille de page ne peut pas dépasser 50.' })
  pageSize: number = 20;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** Aplatit les searchParams de la requete en objet pour la validation DTO. */
export function queryToObject(req: Request & { nextUrl: { searchParams: URLSearchParams } }): Record<string, string> {
  const out: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}
