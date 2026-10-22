import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { getDashboard } from '@/services/dashboard';

/**
 * GET /api/dashboard — indicateurs du tableau de bord (DASHBOARD_VIEW).
 * Deux portees : ORGANIZATION (patron, chiffres de son restaurant) ou
 * PLATFORM (admin technique, agregats de toutes les organisations).
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requirePermissionAuth(req, Permission.DASHBOARD_VIEW);
  return NextResponse.json(await getDashboard(auth), { status: 200 });
});
