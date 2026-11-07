import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { loadEnv } from '@/lib/env';
import { rateLimit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/request-info';
import { setSessionCookie } from '@/lib/session-cookie';
import { validateDto } from '@/lib/validation';
import { RegisterClientDto } from '@/dto/client.dto';
import { registerClient } from '@/services/clients';

/**
 * POST /api/public/customers/register — inscription d'un client dans la table
 * USERS existante (accountType CLIENT). Ouvre une session client immediatement :
 * le visiteur repart connecte et retourne a l'action qu'il voulait faire.
 */
export const POST = apiPublic(async (req: NextRequest) => {
  rateLimit(`client-register:${clientIp(req) ?? 'anonymous'}`, loadEnv().rateLimit.loginPerMinute);
  const dto = await validateDto(RegisterClientDto, await req.json());
  const { body, token } = await registerClient(dto, req);
  return setSessionCookie(NextResponse.json(body, { status: 201 }), token);
});
