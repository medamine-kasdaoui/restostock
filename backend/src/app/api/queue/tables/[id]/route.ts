import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { UpdateQueueTableDto } from '@/dto/queue.dto';
import { updateQueueTable } from '@/services/queue';
import { validateDto } from '@/lib/validation';

export const PATCH = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireOrgPermission(req, Permission.QUEUE_CONFIGURE);
  const { id } = await ctx.params;
  const dto = await validateDto(UpdateQueueTableDto, await req.json());
  return NextResponse.json(await updateQueueTable(auth, assertUuid(id), dto, req));
});
