import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrganization } from '@/lib/guards';
import { deliveryAssignmentOptions } from '@/services/orders';

/** GET /api/orders/deliveries/assignment-options — livreurs actifs du restaurant. */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrganization(req);
  return NextResponse.json(await deliveryAssignmentOptions(auth), { status: 200 });
});
