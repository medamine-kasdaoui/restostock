/**
 * Protection CSRF. La session voyage dans un cookie, que le navigateur joint
 * automatiquement : un site malveillant pourrait donc tenter de declencher une
 * action en notre nom. On refuse toute modification venant d'une autre origine.
 * (Le cookie SameSite=Lax bloque deja la plupart des cas ; ceci est une 2e barriere.)
 * Port fidele de backend/src/common/guards/origin.guard.ts :
 * - methode sure (GET/HEAD/OPTIONS) : toujours autorisee ;
 * - pas d'en-tete Origin = appel hors navigateur (app mobile, tests, curl) :
 *   aucun cookie tiers en jeu, donc autorise.
 */
import type { NextRequest } from 'next/server';
import { loadEnv } from './env';
import { Errors } from './errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function assertOrigin(req: NextRequest): void {
  if (SAFE_METHODS.has(req.method)) return;
  const origin = req.headers.get('origin');
  if (!origin) return;
  const allowed = new Set(loadEnv().frontendOrigin.split(',').map((o) => o.trim()));
  if (!allowed.has(origin)) throw Errors.forbidden('Requête refusée : origine non autorisée.');
}
