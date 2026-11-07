import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireClient } from '@/lib/guards';
import { clientQueueEntry } from '@/services/queue';

export const GET = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireClient(req);
  const { id } = await ctx.params;
  return NextResponse.json(await clientQueueEntry(auth, assertUuid(id)));
});
