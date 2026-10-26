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
import { createHash } from 'node:crypto';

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
import { loadAuth } from './guards';
import { IdempotencyRecordModel } from '@/models/idempotency-record';
import { AppError } from './errors';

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
      const idempotencyKey = req.headers.get('Idempotency-Key')?.trim();
      if (idempotencyKey && req.method !== 'GET' && req.method !== 'HEAD') {
        return await runIdempotent(req, ctx, handler, idempotencyKey);
      }
      return await handler(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

async function runIdempotent<C extends Ctx>(req: NextRequest, ctx: C, handler: Handler<C>, key: string): Promise<NextResponse> {
  if (key.length < 8 || key.length > 100) throw new AppError(400, 'INVALID_IDEMPOTENCY_KEY', 'Clé de synchronisation invalide.');
  const auth = await loadAuth(req);
  if (!auth || auth === 'suspended') throw new AppError(401, 'UNAUTHENTICATED', 'Reconnectez-vous pour synchroniser les opérations hors ligne.');

  const url = new URL(req.url);
  const bodyHash = await hashRequestBody(req);
  const requestHash = createHash('sha256').update(`${req.method}\n${url.pathname}${url.search}\n${bodyHash}`).digest('hex');
  const scope = auth.organizationId ?? 'global';
  const identity = { userId: auth.userId, organizationScope: scope, key };
  await IdempotencyRecordModel.init();
  let record = await IdempotencyRecordModel.findOne(identity).lean();

  if (record) {
    if (record.requestHash !== requestHash) throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Cette clé est déjà liée à une autre opération.');
    throw new AppError(409, record.state === 'COMPLETED' ? 'IDEMPOTENCY_REPLAYED' : 'IDEMPOTENCY_PROCESSING',
      record.state === 'COMPLETED' ? 'Cette opération a déjà été appliquée.' : 'Cette opération est déjà en cours ou son résultat doit être vérifié.');
  }

  try {
    await IdempotencyRecordModel.create({
      ...identity,
      requestHash,
      state: 'PROCESSING',
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
    });
  } catch (error) {
    // Deux synchronisations simultanées : la contrainte unique réserve une seule exécution.
    record = await IdempotencyRecordModel.findOne(identity).lean();
    if (!record) throw error;
    if (record.requestHash !== requestHash) throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Cette clé est déjà liée à une autre opération.');
    throw new AppError(409, record.state === 'COMPLETED' ? 'IDEMPOTENCY_REPLAYED' : 'IDEMPOTENCY_PROCESSING', 'Cette opération est déjà enregistrée.');
  }

  let response: NextResponse;
  try {
    response = await handler(req, ctx);
  } catch (error) {
    response = errorResponse(error);
  }
  if (response.status < 500) {
    await IdempotencyRecordModel.updateOne(identity, { $set: { state: 'COMPLETED' } });
  }
  // En cas de 5xx, la réservation reste PROCESSING : on ne rejoue pas à l'aveugle
  // une mutation dont le commit pourrait avoir réussi avant la panne.
  return response;
}

async function hashRequestBody(req: NextRequest): Promise<string> {
  const contentType = req.headers.get('content-type') ?? '';
  if (contentType.includes('multipart/form-data')) {
    const form = await req.clone().formData();
    const parts: unknown[] = [];
    for (const [name, value] of form.entries()) {
      if (typeof value === 'string') parts.push([name, 'text', value]);
      else {
        const contentHash = createHash('sha256').update(Buffer.from(await value.arrayBuffer())).digest('hex');
        parts.push([name, 'file', value.name, value.type, value.size, contentHash]);
      }
    }
    return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
  }
  return createHash('sha256').update(await req.clone().text()).digest('hex');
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
