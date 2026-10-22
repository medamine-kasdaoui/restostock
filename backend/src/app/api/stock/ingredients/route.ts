import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { IngredientsQueryDto } from '@/dto/stock-queries.dto';
import { CreateIngredientDto } from '@/dto/ingredient.dto';
import { createIngredient, listIngredients } from '@/services/ingredients';

/**
 * GET /api/stock/ingredients — ingredients du restaurant actif (STOCK_READ).
 * Le stock est recalcule par le serveur (jamais lu d'une colonne figee).
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  const query = await validateDto(IngredientsQueryDto, queryToObject(req));
  return NextResponse.json(await listIngredients(auth, query), { status: 200 });
});

/**
 * POST /api/stock/ingredients — creation d'un ingredient (STOCK_MANAGE) → 201.
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_MANAGE);
  const dto = await validateDto(CreateIngredientDto, await req.json());
  return NextResponse.json(await createIngredient(auth, dto, req), { status: 201 });
});
