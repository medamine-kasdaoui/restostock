import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { rerunScanOcr } from '@/services/scans';

/**
 * POST /api/stock/scans/:id/ocr — relance la reconnaissance (STOCK_ADJUST) :
 * bouton « Relancer l'OCR » de l'atelier, apres un echec ou un service
 * redevenu disponible. Retourne 503 si le service n'est pas configure.
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_ADJUST);
  return NextResponse.json(await rerunScanOcr(auth, id, req), { status: 200 });
});
