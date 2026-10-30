import { Transform } from 'class-transformer';
import { IsEmail, IsString, Matches, MaxLength } from 'class-validator';
import { StrongPassword } from '../lib/password-policy';

export class PasswordResetRequestDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Saisissez une adresse e-mail valide.' })
  @MaxLength(160, { message: 'Adresse e-mail trop longue.' })
  email: string;
}

export class PasswordResetConfirmDto {
  @IsString({ message: 'Lien invalide.' })
  @Matches(/^[a-f0-9]{64}$/, { message: 'Lien invalide.' })
  token: string;

  @StrongPassword()
  newPassword: string;
}
