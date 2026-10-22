import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Adresse e-mail invalide.' })
  @MaxLength(160, { message: 'Adresse e-mail trop longue.' })
  email: string;

  // Pas de regle de complexite ici : on verifie seulement le mot de passe existant.
  @IsString({ message: 'Le mot de passe est obligatoire.' })
  @MinLength(1, { message: 'Le mot de passe est obligatoire.' })
  @MaxLength(72, { message: 'Mot de passe trop long.' })
  password: string;
}
