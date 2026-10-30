import { NextResponse, type NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { assertUuid, requirePermissionAuth } from '@/lib/guards';
import { Permission } from '@/lib/permissions';
import { decideRegistration } from '@/services/onboarding';

/** POST /api/registrations/:id/approve — decision du super administrateur. */
export const POST = api(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  assertUuid(id);
  const auth = await requirePermissionAuth(req, Permission.ORGANIZATIONS_MANAGE);
  return NextResponse.json(await decideRegistration(auth, id, 'approve', null, req));
});
