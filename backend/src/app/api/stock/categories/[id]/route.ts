import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { validateDto } from '@/lib/validation';
import { UpdateCategoryDto } from '@/dto/category.dto';
import { updateCategory } from '@/services/categories';

/**
 * PATCH /api/stock/categories/:id — modification d'une categorie
 * (STOCK_MANAGE). Archivage logique (active) conserve dans l'historique.
 */
export const PATCH = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.STOCK_MANAGE);
  const dto = await validateDto(UpdateCategoryDto, await req.json());
  return NextResponse.json(await updateCategory(auth, id, dto, req), { status: 200 });
});
