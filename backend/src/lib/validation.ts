/**
 * Validation des donnees recues, equivalent du ValidationPipe global de NestJS :
 * - whitelist : supprime les champs non declares dans le DTO ;
 * - forbidNonWhitelisted : refuse la requete s'il y en a. C'est ce qui empeche
 *   d'envoyer en douce { "isPlatformAdmin": true } ou { "organizationId": "..." }.
 * Meme enveloppe d'erreur : { statusCode, code, message, fields? }.
 */
import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { AppError } from './errors';

/** Aplatit les erreurs (y compris imbriquees : owner.email) en { champ: message }. */
function flatten(errors: ValidationError[], parent = '', out: Record<string, string> = {}): Record<string, string> {
  for (const err of errors) {
    const path = parent ? `${parent}.${err.property}` : err.property;
    if (err.constraints) {
      // Un seul message par champ : le premier suffit a l'utilisateur.
      out[path] = Object.values(err.constraints)[0] as string;
    }
    if (err.children?.length) flatten(err.children, path, out);
  }
  return out;
}

export async function validateDto<T extends object>(dto: new () => T, body: unknown): Promise<T> {
  const instance = plainToInstance(dto, body ?? {});
  const errors = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length > 0) {
    const fields = flatten(errors);
    const unknown = Object.entries(fields).find(([, m]) => m.includes('should not exist'));
    if (unknown) {
      throw new AppError(400, 'UNKNOWN_FIELD', `Champ non autorisé : ${unknown[0]}.`);
    }
    throw new AppError(400, 'VALIDATION_ERROR', 'Certains champs sont invalides.', fields);
  }
  return instance;
}
