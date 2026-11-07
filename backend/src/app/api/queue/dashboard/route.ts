import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { queueDashboard } from '@/services/queue';

export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.QUEUE_CONFIGURE);
  return NextResponse.json(await queueDashboard(auth));
});
