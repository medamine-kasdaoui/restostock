import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { loadEnv } from '@/lib/env';
import { noContent } from '@/lib/http';
import { loadAuth } from '@/lib/guards';
import { logout } from '@/services/auth';

/**
 * POST /api/auth/logout — public : une session deja expiree doit quand meme
 * pouvoir effacer son cookie.
 */
export const POST = api(async (req: NextRequest) => {
  // 'suspended' compte comme absent : la deconnexion reste possible.
  const auth = await loadAuth(req);
  await logout(auth === 'suspended' ? undefined : (auth ?? undefined), req);

  const res = noContent();
  const env = loadEnv();
  res.cookies.set(env.session.cookieName, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.session.cookieSecure,
    path: '/',
    maxAge: 0, // expiration immediate : le navigateur supprime le cookie
  });
  return res;
});
