import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { ScansQueryDto } from '@/dto/stock-queries.dto';
import { CreateScanDto } from '@/dto/scan.dto';
import { createScan, listScans } from '@/services/scans';

/**
 * GET /api/stock/scans — liste des factures/bons scannes (STOCK_READ),
 * filtrable par statut.
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  const query = await validateDto(ScansQueryDto, queryToObject(req));
  return NextResponse.json(await listScans(auth, query), { status: 200 });
});

/**
 * POST /api/stock/scans — depot du document (STOCK_ADJUST) → 201. Le fichier
 * est stocke par le relai Next.js (Etape 6) ; l'OCR tourne en tache de fond.
 */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_ADJUST);
  const dto = await validateDto(CreateScanDto, await req.json());
  return NextResponse.json(await createScan(auth, dto, req), { status: 201 });
});
