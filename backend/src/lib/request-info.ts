import type { NextRequest } from 'next/server';

/**
 * Adresse IP du client. NextRequest n'expose pas `ip` de facon fiable partout :
 * on lit X-Forwarded-For (pose par le relai Next.js du frontend, ou par expo
 * en local via le LAN).
 */
export function clientIp(req: NextRequest): string | null {
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = forwarded?.split(',')[0]?.trim() ?? '';
  return ip.slice(0, 64) || null;
}

export function userAgent(req: NextRequest): string | null {
  return (req.headers.get('user-agent') ?? '').slice(0, 255) || null;
}
