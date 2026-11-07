import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { validateDto } from '@/lib/validation';
import { loadAuth } from '@/lib/guards';
import { JoinQueueDto } from '@/dto/queue.dto';
import { joinQueue } from '@/services/queue';

/** POST /api/public/queue/:slug — inscription anonyme ou liaison au compte CLIENT déjà connecté. */
export const POST = apiPublic(async (req: NextRequest, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const dto = await validateDto(JoinQueueDto, await req.json());
  const auth = await loadAuth(req);
  const customerId = auth && auth !== 'suspended' && auth.accountType === 'CLIENT' ? auth.userId : null;
  return NextResponse.json(await joinQueue(slug, dto, customerId), { status: 201 });
});
