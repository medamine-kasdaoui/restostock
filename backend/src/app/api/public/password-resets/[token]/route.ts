import type { NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { clientIp } from '@/lib/request-info';
import { privateJson } from '@/lib/private-response';
import { rateLimit } from '@/lib/rate-limit';
import { checkResetToken } from '@/services/password-reset';

/** GET /api/public/password-resets/:token — le lien est-il encore valable ? (sans consommer le jeton) */
export const GET = apiPublic(async (req: NextRequest, ctx: { params: Promise<{ token: string }> }) => {
  rateLimit(`password-reset-read:${clientIp(req) ?? 'anonymous'}`, 30);
  const { token } = await ctx.params;
  return privateJson(await checkResetToken(token));
});
