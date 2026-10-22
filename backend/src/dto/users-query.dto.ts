import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQuery } from '../lib/pagination';
import { MembershipRole } from '../lib/permissions';
import { MembershipStatus } from '../models/membership';

export class UsersQueryDto extends PaginationQuery {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'La recherche est trop longue.' })
  search?: string;

  @IsOptional()
  @IsEnum(MembershipRole, { message: 'Rôle invalide.' })
  role?: MembershipRole;

  @IsOptional()
  @IsEnum(MembershipStatus, { message: 'Statut invalide.' })
  status?: MembershipStatus;
}
