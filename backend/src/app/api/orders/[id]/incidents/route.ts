import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrganization } from '@/lib/guards';
import { validateDto } from '@/lib/validation';
import { CreateIncidentDto } from '@/dto/order.dto';
import { createIncident } from '@/services/orders';

/** POST /api/orders/:id/incidents — signale un incident sur une commande. */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrganization(req);
  const dto = await validateDto(CreateIncidentDto, await req.json());
  return NextResponse.json(await createIncident(auth, id, dto, req), { status: 200 });
});
