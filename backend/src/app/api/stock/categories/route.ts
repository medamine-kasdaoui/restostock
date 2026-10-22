import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { CategoriesQueryDto } from '@/dto/stock-queries.dto';
import { CreateCategoryDto } from '@/dto/category.dto';
import { createCategory, listCategories } from '@/services/categories';

/**
 * GET /api/stock/categories — categories du restaurant actif (STOCK_READ),
 * avec le nombre d'ingredients actifs rattaches par categorie.
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  const query = await validateDto(CategoriesQueryDto, queryToObject(req));
  return NextResponse.json(await listCategories(auth, query), { status: 200 });
});

/**
 * POST /api/stock/categories — creation d'une categorie (STOCK_MANAGE) → 201.
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_MANAGE);
  const dto = await validateDto(CreateCategoryDto, await req.json());
  return NextResponse.json(await createCategory(auth, dto, req), { status: 201 });
});
