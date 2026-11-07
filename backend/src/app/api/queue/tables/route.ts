import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { CreateQueueTableDto } from '@/dto/queue.dto';
import { createQueueTable, getQueueTables } from '@/services/queue';
import { validateDto } from '@/lib/validation';

export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.QUEUE_MANAGE);
  return NextResponse.json(await getQueueTables(auth));
});

export const POST = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.QUEUE_CONFIGURE);
  const dto = await validateDto(CreateQueueTableDto, await req.json());
  return NextResponse.json(await createQueueTable(auth, dto, req), { status: 201 });
});
