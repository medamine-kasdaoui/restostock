import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { UpdateLotDto } from '@/dto/lot.dto';
import { updateLot } from '@/services/lots';

/**
 * PATCH /api/stock/lots/:id — correction de metadonnees (peremption, cout)
 * uniquement (STOCK_MANAGE). La quantite ne se change JAMAIS ici : elle passe
 * par un mouvement trace (journal immuable).
 */
export const PATCH = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_MANAGE);
  const dto = await validateDto(UpdateLotDto, await req.json());
  return NextResponse.json(await updateLot(auth, id, dto, req), { status: 200 });
});
