import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { LotsQueryDto } from '@/dto/stock-queries.dto';
import { CreateLotDto } from '@/dto/lot.dto';
import { createLot, listLots } from '@/services/lots';

/**
 * GET /api/stock/lots — liste des lots (STOCK_READ), tri FEFO (peremption
 * croissante, dates inconnues en dernier), filtrable par ingredient/statut.
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  const query = await validateDto(LotsQueryDto, queryToObject(req));
  return NextResponse.json(await listLots(auth, query), { status: 200 });
});

/**
 * POST /api/stock/lots — reception fournisseur (STOCK_MANAGE) : cree le lot ET
 * son mouvement d'entree dans la meme transaction → 201.
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_MANAGE);
  const dto = await validateDto(CreateLotDto, await req.json());
  return NextResponse.json(await createLot(auth, dto, req), { status: 201 });
});
