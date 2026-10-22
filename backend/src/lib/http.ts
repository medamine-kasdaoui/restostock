/**
 * Reponses d'erreur et enveloppe commune des routes.
 * Toute route leve AppError ; l'enveloppe servie est { statusCode, code, message, fields? }
 * — identique a celle du backend NestJS, pour ne pas casser le contrat du frontend.
 */
import { NextResponse } from 'next/server';
import { AppError } from './errors';

/** Reponse d'erreur attendue par le frontend. */
export function errorResponse(err: unknown): NextResponse {
  if (err instanceof AppError) {
    return NextResponse.json(err.toResponse(), { status: err.statusCode });
  }
  // Jamais de details internes au client : trace dans les logs serveur seulement.
  console.error('[api] erreur interne :', err);
  return NextResponse.json(
    { statusCode: 500, code: 'INTERNAL', message: 'Erreur interne du serveur.' },
    { status: 500 },
  );
}

/** Reponse 204 (aucun contenu) — utilisee par la deconnexion. */
export function noContent(): NextResponse {
  return new NextResponse(null, { status: 204 });
}
