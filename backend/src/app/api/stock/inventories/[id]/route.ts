import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { getInventory } from '@/services/inventories';

/**
 * GET /api/stock/inventories/:id — detail d'un inventaire (STOCK_READ) avec
 * toutes ses lignes (stock theorique fige, comptage, ecart, motif).
 */
export const GET = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  return NextResponse.json(await getInventory(auth, id), { status: 200 });
});
