import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { RangeQueryDto } from '@/dto/staff.dto';
import { getAnomalies } from '@/services/staff-insights';

/** GET /api/staff/anomalies?from&to — anomalies de pointage et synthese (STAFF_MANAGE). */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_MANAGE);
  const query = await validateDto(RangeQueryDto, queryToObject(req));
  return NextResponse.json(await getAnomalies(auth, query), { status: 200 });
});
