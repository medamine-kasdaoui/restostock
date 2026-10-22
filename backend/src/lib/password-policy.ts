import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/**
 * Regle de mot de passe commune (creation de compte et changement).
 * 72 caracteres max : au-dela, bcrypt ignore la suite sans prevenir.
 * (Port sans NestJS : application directe des validateurs sur la propriete.)
 */
export function StrongPassword(): PropertyDecorator {
  return (target: object, propertyKey: string | symbol) => {
    IsString({ message: 'Le mot de passe est obligatoire.' })(target, propertyKey);
    MinLength(10, { message: 'Le mot de passe doit contenir au moins 10 caractères.' })(target, propertyKey);
    MaxLength(72, { message: 'Le mot de passe ne peut pas dépasser 72 caractères.' })(target, propertyKey);
    Matches(/[A-Za-z]/, { message: 'Le mot de passe doit contenir au moins une lettre.' })(target, propertyKey);
    Matches(/\d/, { message: 'Le mot de passe doit contenir au moins un chiffre.' })(target, propertyKey);
  };
}
