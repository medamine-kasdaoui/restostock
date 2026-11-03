import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireStaff } from '@/lib/guards';
import { listForUser } from '@/services/notifications';

/** GET /api/notifications — les 30 dernieres notifications DU compte d'equipe. */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireStaff(req);
  return NextResponse.json(await listForUser(auth));
});
