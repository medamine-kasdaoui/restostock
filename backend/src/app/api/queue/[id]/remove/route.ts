import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { RemoveQueueEntryDto } from '@/dto/queue.dto';
import { removeQueueEntry } from '@/services/queue';
import { validateDto } from '@/lib/validation';

export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireOrgPermission(req, Permission.QUEUE_MANAGE);
  const { id } = await ctx.params;
  const dto = await validateDto(RemoveQueueEntryDto, await req.json());
  return NextResponse.json(await removeQueueEntry(auth, assertUuid(id), dto, req));
});
