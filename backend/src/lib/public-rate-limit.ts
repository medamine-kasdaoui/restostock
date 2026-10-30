import { createHash } from 'node:crypto';
import type { Model } from 'mongoose';
import { PublicApiRateLimit } from '../models';

const WINDOW_MS = 60_000;

function routeGroup(method: string, path: string[]) {
  if (['media', 'models'].includes(path[1]) && path.length === 3 && method === 'GET') return 'media-read';
  if (path[1] === 'menus' && path.length === 3 && method === 'GET') return 'menu-read';
  if (path[1] === 'menus' && path.length === 4 && path[3] === 'orders' && method === 'POST') return 'order-create';
  if (path[1] === 'orders' && path.length === 3 && method === 'GET') return 'tracking-read';
  if (path[1] === 'password-resets') return method === 'GET' ? 'recovery-read' : path[2] === 'confirm' ? 'recovery-confirm' : 'recovery-request';
  return 'other';
}

export async function limitPublicRequest(request: Request, path: string[]) {
  const configuredLimit = Number(process.env.PUBLIC_API_RATE_LIMIT_PER_MINUTE ?? 60);
  const defaultLimit = Number.isFinite(configuredLimit) ? Math.max(1, Math.floor(configuredLimit)) : 60;
  const group = routeGroup(request.method.toUpperCase(), path);
  const limit = ['recovery-request', 'recovery-confirm'].includes(group) ? Math.min(defaultLimit, 10) : defaultLimit;
  const now = Date.now();
  const windowNumber = Math.floor(now / WINDOW_MS);
  const address = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const bucket = createHash('sha256').update(`${address}\0${group}\0${windowNumber}`).digest('hex');
  const expiresAt = new Date((windowNumber + 2) * WINDOW_MS);
  let row: any;
  try {
    row = await (PublicApiRateLimit as Model<any>).findOneAndUpdate(
      { _id: bucket },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, new: true },
    );
  } catch (error: any) {
    if (error?.code !== 11000) throw error;
    row = await (PublicApiRateLimit as Model<any>).findOneAndUpdate({ _id: bucket }, { $inc: { count: 1 } }, { new: true });
    if (!row) throw error;
  }

  if (row.count <= limit) return null;
  const retryAfter = Math.max(1, Math.ceil(((windowNumber + 1) * WINDOW_MS - Date.now()) / 1000));
  return Response.json(
    { statusCode: 429, code: 'PUBLIC_RATE_LIMITED', message: 'Trop de requêtes. Réessayez dans quelques instants.' },
    { status: 429, headers: { 'Retry-After': String(retryAfter), 'Cache-Control': 'no-store' } },
  );
}
