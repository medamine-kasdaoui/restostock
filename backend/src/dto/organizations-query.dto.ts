import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQuery } from '../lib/pagination';
import { OrganizationType } from '../lib/permissions';
import { OrganizationStatus } from '../models/organization';

export class OrganizationsQueryDto extends PaginationQuery {
  @IsOptional()
  @IsEnum(OrganizationType, { message: 'Type invalide.' })
  type?: OrganizationType;

  @IsOptional()
  @IsEnum(OrganizationStatus, { message: 'Statut invalide.' })
  status?: OrganizationStatus;

  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'La recherche est trop longue.' })
  search?: string;
}
