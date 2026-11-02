import type { NextResponse } from 'next/server';
import { loadEnv } from './env';

/**
 * Pose le cookie de session httpOnly sur la reponse.
 * Meme contrat pour la connexion equipe et l'espace client : un seul endroit
 * ou les attributs de securite sont ecrits (httpOnly, sameSite, secure, path).
 */
export function setSessionCookie(res: NextResponse, token: string): NextResponse {
  const env = loadEnv();
  res.cookies.set(env.session.cookieName, token, {
    httpOnly: true, // illisible par JavaScript : une faille XSS ne peut pas voler la session
    sameSite: 'lax', // non envoye par les formulaires d'autres sites (CSRF)
    secure: env.session.cookieSecure, // HTTPS uniquement en production
    path: '/',
    maxAge: env.session.ttlHours * 3600_000,
  });
  return res;
}
