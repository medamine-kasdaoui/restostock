import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { cancelInventory } from '@/services/inventories';

/**
 * POST /api/stock/inventories/:id/cancel — abandon du comptage (STOCK_ADJUST)
 * avant validation ; aucun mouvement n'en decoule.
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_ADJUST);
  return NextResponse.json(await cancelInventory(auth, id, req), { status: 200 });
});
