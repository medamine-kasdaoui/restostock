import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireClient } from '@/lib/guards';
import { listForUser } from '@/services/notifications';

/** GET /api/client/notifications — les 30 dernieres notifications DU client connecte. */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireClient(req);
  return NextResponse.json(await listForUser(auth));
});
