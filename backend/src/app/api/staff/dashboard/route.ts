import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { getDashboard } from '@/services/staff-insights';

/** GET /api/staff/dashboard — vue du jour : presents, absents, retards, heures de la semaine (STAFF_READ). */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_READ);
  return NextResponse.json(await getDashboard(auth), { status: 200 });
});
