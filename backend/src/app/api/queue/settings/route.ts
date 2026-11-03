import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { QueueSettingsDto } from '@/dto/queue.dto';
import { getQueueSettings, updateQueueSettings } from '@/services/queue';
import { validateDto } from '@/lib/validation';

export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.QUEUE_MANAGE);
  return NextResponse.json(await getQueueSettings(auth));
});

export const PATCH = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.QUEUE_CONFIGURE);
  const dto = await validateDto(QueueSettingsDto, await req.json());
  return NextResponse.json(await updateQueueSettings(auth, dto, req));
});
