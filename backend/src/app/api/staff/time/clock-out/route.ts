import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { clockOut } from '@/services/staff-time';

/** POST /api/staff/time/clock-out — je pars (STAFF_SELF). La personne vient de la session, jamais du corps de la requete. */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  return NextResponse.json(await clockOut(auth), { status: 200 });
});
