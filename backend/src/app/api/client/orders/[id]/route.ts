import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireClient } from '@/lib/guards';
import { getMyOrder } from '@/services/clients';

type Context = { params: Promise<{ id: string }> };

/**
 * GET /api/client/orders/:id — detail d'une commande.
 * 404 si la commande appartient a un autre client : on ne revele jamais
 * l'existence d'une commande d'autrui (pas de 403, qui confirmerait son existence).
 */
export const GET = api(async (req: NextRequest, ctx: Context) => {
  const auth = await requireClient(req);
  const { id } = await ctx.params;
  return NextResponse.json(await getMyOrder(auth, id));
});
