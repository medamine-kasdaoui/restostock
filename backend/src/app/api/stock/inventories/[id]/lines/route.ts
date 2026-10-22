import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { SaveLinesDto } from '@/dto/inventory.dto';
import { saveInventoryLines } from '@/services/inventories';

/**
 * POST /api/stock/inventories/:id/lines — saisie (ou re-saisie) des compteurs
 * (STOCK_ADJUST). L'ecart est calcule par le serveur, jamais par le client.
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_ADJUST);
  const dto = await validateDto(SaveLinesDto, await req.json());
  return NextResponse.json(await saveInventoryLines(auth, id, dto.lines), { status: 200 });
});
