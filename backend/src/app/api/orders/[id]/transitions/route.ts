import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrganization } from '@/lib/guards';
import { validateDto } from '@/lib/validation';
import { OrderTransitionDto } from '@/dto/order.dto';
import { transition } from '@/services/orders';

/** POST /api/orders/:id/transitions — transition du cycle de vie (permission verifiee dans le service). */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrganization(req);
  const dto = await validateDto(OrderTransitionDto, await req.json());
  return NextResponse.json(await transition(auth, id, dto, req), { status: 200 });
});
