import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { getMyDay } from '@/services/staff-time';

/** GET /api/staff/me — ma journee : session de pointage, mes services du jour, mes derniers pointages (STAFF_SELF). */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  return NextResponse.json(await getMyDay(auth), { status: 200 });
});
