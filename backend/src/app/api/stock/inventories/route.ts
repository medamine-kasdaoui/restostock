import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { PaginationQuery } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { CreateInventoryDto } from '@/dto/inventory.dto';
import { createInventory, listInventories } from '@/services/inventories';

/**
 * GET /api/stock/inventories — historique des inventaires (STOCK_READ).
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  const query = await validateDto(PaginationQuery, queryToObject(req));
  return NextResponse.json(await listInventories(auth, query), { status: 200 });
});

/**
 * POST /api/stock/inventories — ouverture d'un comptage (STOCK_ADJUST) → 201.
 * Une seule IN_PROGRESS a la fois par restaurant (verrou + index partiel).
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_ADJUST);
  const dto = await validateDto(CreateInventoryDto, await req.json());
  return NextResponse.json(await createInventory(auth, dto, req), { status: 201 });
});
