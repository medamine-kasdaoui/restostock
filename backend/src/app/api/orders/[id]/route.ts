import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrganization } from '@/lib/guards';
import { get } from '@/services/orders';

/** GET /api/orders/:id — detail d'une commande du restaurant connecte. */
export const GET = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrganization(req);
  return NextResponse.json(await get(auth, id), { status: 200 });
});
