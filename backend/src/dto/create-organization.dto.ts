import { Type } from 'class-transformer';
import { IsDefined, IsEnum, ValidateNested } from 'class-validator';
import { OrganizationType } from '../lib/permissions';
import { AccountIdentityDto } from './account-identity.dto';
import { OrganizationProfileDto } from './organization-profile.dto';

export class CreateOrganizationDto extends OrganizationProfileDto {
  @IsEnum(OrganizationType, { message: "Type d'organisation invalide." })
  type: OrganizationType;

  /** Compte principal : patron (restaurant) ou fournisseur (organisation fournisseur). */
  @IsDefined({ message: 'Le compte principal est obligatoire.' })
  @ValidateNested()
  @Type(() => AccountIdentityDto)
  owner: AccountIdentityDto;
}
