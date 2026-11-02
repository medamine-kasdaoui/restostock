import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { listTeam } from '@/services/staff';

/** GET /api/staff/team — equipe du restaurant avec fiches (STAFF_READ : patron, chef). */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_READ);
  return NextResponse.json(await listTeam(auth), { status: 200 });
});
