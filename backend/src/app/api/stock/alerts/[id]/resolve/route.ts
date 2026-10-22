import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { resolveAlert } from '@/services/alerts';

/**
 * POST /api/stock/alerts/:id/resolve — resolution manuelle d'une alerte
 * (STOCK_ADJUST). L'etat RESOLVED conserve l'historique.
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_ADJUST);
  return NextResponse.json(await resolveAlert(auth, id, req), { status: 200 });
});
