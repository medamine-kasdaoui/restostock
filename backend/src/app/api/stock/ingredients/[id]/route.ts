import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { UpdateIngredientDto } from '@/dto/ingredient.dto';
import { getIngredient, updateIngredient } from '@/services/ingredients';

/**
 * GET /api/stock/ingredients/:id — fiche complete (STOCK_READ) : identite,
 * stock recalcule, et liste des lots rattaches (tri FEFO).
 */
export const GET = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  return NextResponse.json(await getIngredient(auth, id), { status: 200 });
});

/**
 * PATCH /api/stock/ingredients/:id — modification (STOCK_MANAGE). L'unite de
 * base est verrouillee des que des mouvements existent (BASE_UNIT_LOCKED).
 */
export const PATCH = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_MANAGE);
  const dto = await validateDto(UpdateIngredientDto, await req.json());
  return NextResponse.json(await updateIngredient(auth, id, dto, req), { status: 200 });
});
