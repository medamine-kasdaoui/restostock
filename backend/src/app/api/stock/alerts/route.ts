import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { AlertsQueryDto } from '@/dto/stock-queries.dto';
import { listAlerts } from '@/services/alerts';

/**
 * GET /api/stock/alerts — alertes de stock et de peremption (STOCK_READ),
 * ouvertes d'abord, filtrables par statut et type.
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  const query = await validateDto(AlertsQueryDto, queryToObject(req));
  return NextResponse.json(await listAlerts(auth, query), { status: 200 });
});
