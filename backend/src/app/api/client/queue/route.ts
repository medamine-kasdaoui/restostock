import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireClient } from '@/lib/guards';
import { clientQueueHistory } from '@/services/queue';

export const GET = api(async (req: NextRequest) => {
  const auth = await requireClient(req);
  return NextResponse.json(await clientQueueHistory(auth));
});
