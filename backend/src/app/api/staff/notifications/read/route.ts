import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { markLeaveNotificationsRead } from '@/services/staff-leaves';

/** POST /api/staff/notifications/read — marque mes notifications de congé comme lues (STAFF_SELF). */
export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STAFF_SELF);
  return NextResponse.json(await markLeaveNotificationsRead(auth), { status: 200 });
});
