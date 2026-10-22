import { IsString, MaxLength, MinLength } from 'class-validator';
import { StrongPassword } from '../lib/password-policy';

export class ChangePasswordDto {
  @IsString({ message: 'Le mot de passe actuel est obligatoire.' })
  @MinLength(1, { message: 'Le mot de passe actuel est obligatoire.' })
  @MaxLength(72, { message: 'Mot de passe trop long.' })
  currentPassword: string;

  @StrongPassword()
  newPassword: string;
}
