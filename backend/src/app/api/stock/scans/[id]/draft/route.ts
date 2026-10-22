import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { SaveDraftDto } from '@/dto/scan.dto';
import { saveScanDraft } from '@/services/scans';

/**
 * PUT /api/stock/scans/:id/draft — remplace le brouillon par des lignes saisies
 * ou corrigees a la main (STOCK_ADJUST). Tant que le scan est PENDING ou FAILED.
 */
export const PUT = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_ADJUST);
  const dto = await validateDto(SaveDraftDto, await req.json());
  return NextResponse.json(await saveScanDraft(auth, id, dto), { status: 200 });
});
