import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { MonthQueryDto } from '@/dto/staff.dto';
import { exportMonthHours } from '@/services/staff-time';

/** GET /api/staff/time/export?month=AAAA-MM — heures du mois par employe, en CSV pour la paie (STAFF_MANAGE). */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_MANAGE);
  const { month } = await validateDto(MonthQueryDto, queryToObject(req));
  const csv = await exportMonthHours(auth, month, req);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="heures-${month}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
});
