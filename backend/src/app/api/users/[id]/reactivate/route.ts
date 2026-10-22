import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { MembershipStatus } from '@/models/membership';
import { setUserStatus } from '@/services/users';

/**
 * POST /api/users/:id/reactivate — reactivation d'un compte (USERS_MANAGE).
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.USERS_MANAGE);
  return NextResponse.json(await setUserStatus(auth, id, MembershipStatus.ACTIVE, req), { status: 200 });
});
