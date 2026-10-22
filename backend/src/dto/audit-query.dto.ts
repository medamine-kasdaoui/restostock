import { IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PaginationQuery } from '../lib/pagination';

export class AuditQueryDto extends PaginationQuery {
  @IsOptional()
  @Matches(/^[A-Z_]{3,60}$/, { message: "Type d'action invalide." })
  action?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'La recherche est trop longue.' })
  search?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'Date de début invalide.' })
  from?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'Date de fin invalide.' })
  to?: string;
}
