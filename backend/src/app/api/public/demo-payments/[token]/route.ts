import type { NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { clientIp } from '@/lib/request-info';
import { privateJson } from '@/lib/private-response';
import { rateLimit } from '@/lib/rate-limit';
import { validateDto } from '@/lib/validation';
import { DemoPaymentDto } from '@/dto/registration.dto';
import { confirmDemoPayment, getDemoPayment } from '@/services/onboarding';

type Ctx = { params: Promise<{ token: string }> };

/** GET /api/public/demo-payments/:token — resume de la demande a regler (aucun prelevement reel). */
export const GET = apiPublic(async (req: NextRequest, ctx: Ctx) => {
  rateLimit(`demo-payment-read:${clientIp(req) ?? 'anonymous'}`, 30);
  return privateJson(await getDemoPayment((await ctx.params).token));
});

/** POST /api/public/demo-payments/:token — { outcome: 'success' | 'failed' } ; success provisionne les acces. */
export const POST = apiPublic(async (req: NextRequest, ctx: Ctx) => {
  rateLimit(`demo-payment:${clientIp(req) ?? 'anonymous'}`, 10);
  const dto = await validateDto(DemoPaymentDto, await req.json());
  return privateJson(await confirmDemoPayment((await ctx.params).token, dto.outcome, req));
});
