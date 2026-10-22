import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrganization } from '@/lib/guards';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { OrdersQueryDto } from '@/dto/order.dto';
import { list } from '@/services/orders';

/**
 * GET /api/orders — file des commandes du restaurant, filtree selon le metier.
 * La permission est verifiee dans le service : caisse, cuisine et livraison partagent
 * cette route avec des droits differents.
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrganization(req);
  const query = await validateDto(OrdersQueryDto, queryToObject(req));
  return NextResponse.json(await list(auth, query), { status: 200 });
});
