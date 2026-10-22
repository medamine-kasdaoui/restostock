import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { RejectScanDto } from '@/dto/scan.dto';
import { rejectScan } from '@/services/scans';

/**
 * POST /api/stock/scans/:id/reject — rejet du scan (STOCK_ADJUST) : l'utilisateur
 * choisit la saisie manuelle. Trace pour l'historique.
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_ADJUST);
  const dto = await validateDto(RejectScanDto, await req.json());
  return NextResponse.json(await rejectScan(auth, id, dto, req), { status: 200 });
});
