import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { getScan } from '@/services/scans';

/**
 * GET /api/stock/scans/:id — detail d'un scan (STOCK_READ) : statut, brouillon
 * extrait (lignes, fournisseur, total), taux de confiance et message d'echec.
 */
export const GET = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  return NextResponse.json(await getScan(auth, id), { status: 200 });
});
