import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrganization } from '@/lib/guards';
import { validateDto } from '@/lib/validation';
import { RecordPaymentDto } from '@/dto/order.dto';
import { recordPayment } from '@/services/orders';

/** POST /api/orders/:id/payments — encaissement en espèces (PAYMENTS_RECORD). */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrganization(req);
  const dto = await validateDto(RecordPaymentDto, await req.json());
  return NextResponse.json(await recordPayment(auth, id, dto, req), { status: 200 });
});
