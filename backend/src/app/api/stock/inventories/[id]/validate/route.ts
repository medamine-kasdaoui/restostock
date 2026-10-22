import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateInventory } from '@/services/inventories';

/**
 * POST /api/stock/inventories/:id/validate — validation du comptage
 * (STOCK_MANAGE, en plus de STOCK_ADJUST). Chaque ecart non nul devient un
 * mouvement CORRECTION trace (source INVENTORY) ; aucun stock n'est ecrit
 * directement — tout passe par le journal immuable.
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_MANAGE);
  return NextResponse.json(await validateInventory(auth, id, req), { status: 200 });
});
