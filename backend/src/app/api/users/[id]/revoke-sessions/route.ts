import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requireOrgPermission } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { revokeUserSessions } from '@/services/users';

/**
 * POST /api/users/:id/revoke-sessions — fermeture forcee des sessions (USERS_MANAGE).
 */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requireOrgPermission(req, Permission.USERS_MANAGE);
  return NextResponse.json(await revokeUserSessions(auth, id, req), { status: 200 });
});
