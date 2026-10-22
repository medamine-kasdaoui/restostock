import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { loadEnv } from '@/lib/env';
import { rateLimit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/request-info';
import { validateDto } from '@/lib/validation';
import { LoginDto } from '@/dto/login.dto';
import { login } from '@/services/auth';

/**
 * POST /api/auth/login — connexion (public).
 * Limite supplementaire par IP, en memoire, en plus du compteur en base
 * (login-throttle.ts) : deux barrieres, comme dans le backend NestJS.
 */
export const POST = api(async (req: NextRequest) => {
  rateLimit(`login:${clientIp(req) ?? 'anonymous'}`, loadEnv().rateLimit.loginPerMinute);
  const dto = await validateDto(LoginDto, await req.json());
  const { body, token } = await login(dto, req);

  const res = NextResponse.json(body, { status: 200 });
  const env = loadEnv();
  res.cookies.set(env.session.cookieName, token, {
    httpOnly: true, // illisible par JavaScript : une faille XSS ne peut pas voler la session
    sameSite: 'lax', // non envoye par les formulaires d'autres sites (CSRF)
    secure: env.session.cookieSecure, // HTTPS uniquement en production
    path: '/',
    maxAge: env.session.ttlHours * 3600_000,
  });
  return res;
});
