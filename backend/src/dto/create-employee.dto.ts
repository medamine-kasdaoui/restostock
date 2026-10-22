import { ArrayMaxSize, IsArray, IsEnum, IsOptional, IsString } from 'class-validator';
import { MembershipRole } from '../lib/permissions';
import { AccountIdentityDto } from './account-identity.dto';

export class CreateEmployeeDto extends AccountIdentityDto {
  // Tous les roles passent la validation de format ; la REGLE (le patron ne
  // peut pas creer de patron) est verifiee dans le service, avec un message clair.
  @IsEnum(MembershipRole, { message: 'Rôle invalide.' })
  role: MembershipRole;

  @IsOptional()
  @IsArray({ message: 'Les délégations doivent être une liste.' })
  @ArrayMaxSize(10, { message: 'Trop de délégations.' })
  @IsString({ each: true, message: 'Délégation invalide.' })
  delegations?: string[];
}
