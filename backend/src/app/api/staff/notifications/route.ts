import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { listLeaveNotifications } from '@/services/staff-leaves';

/** GET /api/staff/notifications — decisions (validé / refusé) sur mes congés, non lues (STAFF_SELF). */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  return NextResponse.json(await listLeaveNotifications(auth), { status: 200 });
});
