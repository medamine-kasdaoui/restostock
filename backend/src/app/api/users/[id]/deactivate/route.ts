import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { MembershipStatus } from '@/models/membership';
import { setUserStatus } from '@/services/users';

/**
 * POST /api/users/:id/deactivate — suspension d'un compte (USERS_MANAGE).
 * Ferme immediatement les sessions ouvertes dans ce restaurant (ACC-01).
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.USERS_MANAGE);
  return NextResponse.json(await setUserStatus(auth, id, MembershipStatus.SUSPENDED, req), { status: 200 });
});
