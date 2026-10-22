import { registerDecorator, type ValidationArguments, type ValidationOptions } from 'class-validator';

const DECIMAL = /^\d{1,7}(\.\d{1,3})?$/;

/**
 * Chaine decimale strictement positive ("2.500", "12") — quantites metier.
 * On accepte une CHAINE et jamais un flottant : RG-03 (aucune precision
 * perdue par un JSON du type 0.1 + 0.2).
 */
export function IsPositiveDecimal(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isPositiveDecimal',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown): boolean {
          return typeof value === 'string' && DECIMAL.test(value) && Number(value) > 0;
        },
        defaultMessage(args: ValidationArguments): string {
          return `${args.property} doit être une quantité positive (ex. 2.500).`;
        },
      },
    });
  };
}

/** Chaine decimale >= 0 (stock cible, quantite comptee qui peut valoir 0). */
export function IsDecimalAtLeastZero(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isDecimalAtLeastZero',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown): boolean {
          return typeof value === 'string' && DECIMAL.test(value);
        },
        defaultMessage(args: ValidationArguments): string {
          return `${args.property} doit être un nombre positif ou nul (ex. 0.500).`;
        },
      },
    });
  };
}

/** Arrondit a 3 decimales et renvoie une chaine stable pour la base. */
export function dec(value: number): string {
  return (Math.round(value * 1000) / 1000).toFixed(3);
}
