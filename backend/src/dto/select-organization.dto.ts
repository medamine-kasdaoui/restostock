import { IsUUID } from 'class-validator';

export class SelectOrganizationDto {
  @IsUUID('all', { message: 'Organisation invalide.' })
  membershipId: string;
}
