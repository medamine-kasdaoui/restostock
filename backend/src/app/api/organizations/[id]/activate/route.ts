import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { OrganizationStatus } from '@/models/organization';
import { setOrganizationStatus } from '@/services/organizations';

/**
 * POST /api/organizations/:id/activate — activation (B2B-01).
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  return NextResponse.json(await setOrganizationStatus(auth, id, OrganizationStatus.ACTIVE, null, req), { status: 200 });
});
