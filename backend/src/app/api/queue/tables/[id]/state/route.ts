import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { TableStateDto } from '@/dto/queue.dto';
import { setQueueTableState } from '@/services/queue';
import { validateDto } from '@/lib/validation';

export const PATCH = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const auth = await requireOrgPermission(req, Permission.QUEUE_MANAGE);
  const { id } = await ctx.params;
  const dto = await validateDto(TableStateDto, await req.json());
  return NextResponse.json(await setQueueTableState(auth, assertUuid(id), dto, req));
});
