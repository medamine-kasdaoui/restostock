/**
 * Erreur metier avec un code stable (pour le code) et un message lisible
 * (pour l'utilisateur), comme le demande le chapitre 15 du cahier des charges.
 * Corps de reponse : { statusCode, code, message, fields? }
 * (Port fidele de backend/src/common/errors.ts, sans NestJS.)
 */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
  }

  toResponse(): { statusCode: number; code: string; message: string; fields?: Record<string, string> } {
    return { statusCode: this.statusCode, code: this.code, message: this.message, ...(this.fields ? { fields: this.fields } : {}) };
  }
}

export const Errors = {
  unauthenticated: () =>
    new AppError(401, 'UNAUTHENTICATED', 'Votre session a expiré. Veuillez vous reconnecter.'),
  accessSuspended: () =>
    new AppError(401, 'ACCESS_SUSPENDED', "Votre accès a été suspendu. Contactez le responsable de votre organisation."),
  forbidden: (message = "Vous n'avez pas le droit d'effectuer cette action.") =>
    new AppError(403, 'FORBIDDEN', message),
  notFound: (message = 'Élément introuvable.') => new AppError(404, 'NOT_FOUND', message),
  conflict: (code: string, message: string) => new AppError(409, code, message),
  tooManyAttempts: (minutes: number) =>
    new AppError(429, 'TOO_MANY_ATTEMPTS', `Trop de tentatives échouées. Réessayez dans ${minutes} minutes.`),
};
