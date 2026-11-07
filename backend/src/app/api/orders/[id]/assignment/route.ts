import { NextResponse, type NextRequest } from 'next/server';
import { AssignDeliveryDto } from '@/dto/order.dto';
import { api } from '@/lib/api';
import { assertUuid, requireOrganization } from '@/lib/guards';
import { validateDto } from '@/lib/validation';
import { assignDelivery } from '@/services/orders';

/** POST /api/orders/:id/assignment — affecte un livreur actif à la commande. */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrganization(req);
  const dto = await validateDto(AssignDeliveryDto, await req.json());
  return NextResponse.json(await assignDelivery(auth, id, dto, req), { status: 200 });
});
