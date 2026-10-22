import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrganization } from '@/lib/guards';
import { validateDto } from '@/lib/validation';
import { ResolveIncidentDto } from '@/dto/order.dto';
import { resolveIncident } from '@/services/orders';

/** POST /api/orders/:id/incidents/:incidentId/resolve — cloture un incident ouvert. */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string; incidentId: string }> }) => {
  const { id, incidentId } = await ctx.params;
  assertUuid(id);
  assertUuid(incidentId);
  const auth = await requireOrganization(req);
  const dto = await validateDto(ResolveIncidentDto, await req.json());
  return NextResponse.json(await resolveIncident(auth, id, incidentId, dto, req), { status: 200 });
});
