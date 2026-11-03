import { NextResponse, type NextRequest } from 'next/server';
import { CloseStaleOrderDto } from '@/dto/order.dto';
import { api } from '@/lib/api';
import { assertUuid, requireOrganization } from '@/lib/guards';
import { validateDto } from '@/lib/validation';
import { closeStaleOrder } from '@/services/orders';

/** POST /api/orders/:id/close-stale — clôture une commande ancienne avec motif. */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrganization(req);
  const dto = await validateDto(CloseStaleOrderDto, await req.json());
  return NextResponse.json(await closeStaleOrder(auth, id, dto, req), { status: 200 });
});
