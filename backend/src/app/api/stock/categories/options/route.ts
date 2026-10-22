import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { categoryOptions } from '@/services/categories';

/**
 * GET /api/stock/categories/options — liste courte pour les formulaires
 * deroulants (sans pagination) ; uniquement les categories actives.
 */
export const GET = api(async (req: NextRequest) => {
  const auth = await requireOrgPermission(req, Permission.STOCK_READ);
  return NextResponse.json(await categoryOptions(auth), { status: 200 });
});
