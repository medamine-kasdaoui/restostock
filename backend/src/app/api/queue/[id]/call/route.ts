import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { CallQueueEntryDto } from '@/dto/queue.dto';
import { callQueueEntry } from '@/services/queue';
import { validateDto } from '@/lib/validation';

export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireOrgPermission(req, Permission.QUEUE_MANAGE);
  const { id } = await ctx.params;
  const dto = await validateDto(CallQueueEntryDto, await req.json());
  return NextResponse.json(await callQueueEntry(auth, assertUuid(id), dto, req));
});
