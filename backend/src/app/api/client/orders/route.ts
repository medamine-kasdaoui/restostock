import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireClient } from '@/lib/guards';
import { listMyOrders } from '@/services/clients';

/** GET /api/client/orders — historique des commandes DU client connecte (jamais celles des autres). */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireClient(req);
  return NextResponse.json(await listMyOrders(auth));
});
