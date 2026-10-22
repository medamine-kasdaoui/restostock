import { NextResponse, type NextRequest } from 'next/server';
import { apiPublic } from '@/lib/api';
import { validateDto } from '@/lib/validation';
import { CreatePublicOrderDto } from '@/dto/order.dto';
import { createPublicOrder } from '@/services/orders';

/** POST /api/public/menus/:slug/orders — commande sans compte (prix recalcules serveur, cle d'idempotence). */
export const POST = apiPublic(async (req: NextRequest, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  const dto = await validateDto(CreatePublicOrderDto, await req.json());
  const result = await createPublicOrder(slug, dto, req.headers.get('idempotency-key') ?? undefined);
  // POST → 201, comme defineRoute du depot d'equipe ; `replayed: true` indique un rejeu de cle.
  return NextResponse.json(result, { status: 201 });
});
