import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { MovementsQueryDto } from '@/dto/stock-queries.dto';
import { CreateMovementDto } from '@/dto/movement.dto';
import { createMovement, listMovements } from '@/services/movements';

/**
 * GET /api/stock/movements — historique des mouvements (STOCK_READ), tri
 * chronologique inverse, filtrable par ingredient et type.
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  const query = await validateDto(MovementsQueryDto, queryToObject(req));
  return NextResponse.json(await listMovements(auth, query), { status: 200 });
});

/**
 * POST /api/stock/movements — creation d'un mouvement (STOCK_ADJUST) → 201.
 * Un seul endpoint pour tous les types : le garde impose stock.adjust (le
 * minimum commun) ; le SERVICE exige en plus stock.manage pour une ENTREE.
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_ADJUST);
  const dto = await validateDto(CreateMovementDto, await req.json());
  return NextResponse.json(await createMovement(auth, dto, req), { status: 201 });
});
