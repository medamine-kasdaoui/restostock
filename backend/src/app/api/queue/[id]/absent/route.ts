import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { markQueueAbsent } from '@/services/queue';

export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireOrgPermission(req, Permission.QUEUE_MANAGE);
  const { id } = await ctx.params;
  return NextResponse.json(await markQueueAbsent(auth, assertUuid(id), req));
});
