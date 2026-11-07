import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { listLeaveBalances } from '@/services/staff-leaves';

/** GET /api/staff/leaves/balances — soldes de conges payes de l'annee (STAFF_SELF : le mien ; STAFF_READ : l'equipe). */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  return NextResponse.json(await listLeaveBalances(auth), { status: 200 });
});
