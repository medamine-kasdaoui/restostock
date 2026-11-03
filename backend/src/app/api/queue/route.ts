import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { listQueue } from '@/services/queue';

/** GET /api/queue — file du restaurant courant uniquement. */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.QUEUE_MANAGE);
  return NextResponse.json(await listQueue(auth));
});
