import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { openAlertCount } from '@/services/alerts';

/**
 * GET /api/stock/alerts/open-count — compteur d'alertes ouvertes (STOCK_READ),
 * utilise par le badge de navigation du frontend.
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  return NextResponse.json(await openAlertCount(auth), { status: 200 });
});
