import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { ConfirmScanDto } from '@/dto/scan.dto';
import { confirmScan } from '@/services/scans';

/**
 * POST /api/stock/scans/:id/confirm — confirmation explicite (STOCK_MANAGE) :
 * verifie chaque ligne, convertit l'unite, puis cree lot + mouvement d'entree
 * dans UNE transaction. Un echec annule tout.
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_MANAGE);
  const dto = await validateDto(ConfirmScanDto, await req.json());
  return NextResponse.json(await confirmScan(auth, id, dto, req), { status: 200 });
});
