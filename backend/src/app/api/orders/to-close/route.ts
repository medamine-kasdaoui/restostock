import { NextResponse, type NextRequest } from 'next/server';
import { OrdersQueryDto } from '@/dto/order.dto';
import { api } from '@/lib/api';
import { requireOrganization } from '@/lib/guards';
import { queryToObject } from '@/lib/pagination';
import { validateDto } from '@/lib/validation';
import { listToClose } from '@/services/orders';

/** GET /api/orders/to-close — commandes actives d'un jour précédent. */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrganization(req);
  const query = await validateDto(OrdersQueryDto, queryToObject(req));
  return NextResponse.json(await listToClose(auth, query.limit), { status: 200 });
});
