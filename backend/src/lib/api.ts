/**
 * Polyfill `reflect-metadata` : DOIT être le tout premier import des routes.
 * Les décorateurs class-validator/class-transformer des DTOs appellent
 * Reflect.getMetadata/defineMetadata au moment de l'ÉVALUATION de la classe.
 * En NestJS, @nestjs/common l'importait implicitement ; ici on le charge en
 * tête de `lib/api.ts` (importé par chaque route AVANT ses DTOs) pour garantir
 * qu'il précède toujours l'évaluation des classes décorées — indépendamment
 * du moment où Next.js compile un chunk (instrumentation.ts seul ne suffit pas
 * quand une route est compilée à la demande en dev).
 */
import 'reflect-metadata';

/**
 * Helper commun des routes : connexion Mongo + garde d'origine + rate limit +
 * enveloppe d'erreurs identique au backend NestJS.
 * Chaque route n'exprime que sa logique metier.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { connectDb } from './db';
import { assertOrigin } from './origin';
import { rateLimit } from './rate-limit';
import { clientIp } from './request-info';
import { loadEnv } from './env';
import { errorResponse } from './http';

type Ctx = { params: Promise<Record<string, string>> };
type Handler<C extends Ctx = Ctx> = (req: NextRequest, ctx: C) => Promise<NextResponse> | NextResponse;

/**
 * Enveloppe d'une route : rate limit global (par IP), protection CSRF
 * (origine), connexion Mongo, et conversion de toute erreur en enveloppe
 * JSON { statusCode, code, message, fields? }.
 * Le `ctx` (params dynamiques) est transmis tel quel aux routes [id].
 */
export function api<C extends Ctx = Ctx>(handler: Handler<C>): (req: NextRequest, ctx: C) => Promise<NextResponse> {
  return async (req: NextRequest, ctx: C) => {
    try {
      rateLimit(clientIp(req) ?? 'anonymous', loadEnv().rateLimit.perMinute);
      assertOrigin(req);
      await connectDb();
      return await handler(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

/**
 * Variante PUBlique (menu, commande sans compte, suivi par lien secret) :
 * - rate limit dedie et plus etroit (beaucoup de clients sans session) ;
 * - PAS de protection d'origine : le client n'est pas connecte, il n'y a aucun
 *   cookie de session a proteger (le CSRF ne s'applique pas).
 */
export function apiPublic<C extends Ctx = Ctx>(handler: Handler<C>): (req: NextRequest, ctx: C) => Promise<NextResponse> {
  return async (req: NextRequest, ctx: C) => {
    try {
      rateLimit(`public:${clientIp(req) ?? 'anonymous'}`, loadEnv().publicPerMinute);
      await connectDb();
      return await handler(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}
