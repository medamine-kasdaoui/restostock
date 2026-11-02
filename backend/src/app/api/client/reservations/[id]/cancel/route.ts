import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireClient } from '@/lib/guards';
import { validateDto } from '@/lib/validation';
import { CancelReservationDto } from '@/dto/reservation.dto';
import { cancel } from '@/services/reservations';

type Context = { params: Promise<{ id: string }> };

/**
 * POST /api/client/reservations/:id/cancel — annulation par SON client.
 * Une reservation d'un autre compte repond 404 (isolation stricte).
 */
export const POST = api(async (req: NextRequest, ctx: Context) => {
  const auth = await requireClient(req);
  const { id } = await ctx.params;
  const dto = await validateDto(CancelReservationDto, await req.json().catch(() => ({})));
  return NextResponse.json(await cancel(auth, id, dto.reason));
});
